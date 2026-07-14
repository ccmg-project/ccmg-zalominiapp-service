import { BadRequestException, Injectable } from '@nestjs/common';
import * as xlsx from 'xlsx';
import { QuestionStatus, QuestionLanguage } from '../schemas/question.schema';

export const QUESTION_IMPORT_TEMPLATE_FILE_NAME =
  'import_qbroker_template.xlsx';
export const QUESTION_EXPORT_FILE_NAME = 'export_qbroker_questions.xlsx';

const SPREADSHEET_HEADERS = [
  'STT',
  'Nội dung (vi)',
  'Đáp án (vi)',
  'Giải thích (vi)',
  'Nội dung (en)',
  'Đáp án (en)',
  'Giải thích (en)',
  'Đáp án đúng',
  'Sửa đổi',
  'Ưu tiên',
  'Chuyên đề',
  'Import',
  'Status',
];

const SHEET_COLUMN_WIDTHS = [
  { wch: 8 },
  { wch: 60 },
  { wch: 70 },
  { wch: 50 },
  { wch: 60 },
  { wch: 70 },
  { wch: 50 },
  { wch: 14 },
  { wch: 12 },
  { wch: 12 },
  { wch: 12 },
  { wch: 12 },
  { wch: 14 },
];

@Injectable()
export class QuestionSpreadsheetService {
  /**
   * Tạo file mẫu import theo định dạng đa ngôn ngữ.
   */
  buildImportTemplate() {
    const workbook = xlsx.utils.book_new();
    const rows = [
      SPREADSHEET_HEADERS,
      [
        1,
        'Nội dung câu hỏi mẫu?',
        'A. Đáp án thứ nhất\nB. Đáp án thứ hai\nC. Đáp án thứ ba',
        'Giải thích ngắn cho câu hỏi.',
        'Sample question content?',
        'A. First answer\nB. Second answer\nC. Third answer',
        'Short explanation.',
        'A',
        'No',
        'No',
        1,
        'Yes',
        QuestionStatus.ACTIVE,
      ],
      [
        2,
        'Dòng có Import = No sẽ bị bỏ qua.',
        'A. Đáp án thứ nhất\nB. Đáp án thứ hai',
        '',
        '',
        '',
        '',
        'B',
        'No',
        'No',
        1,
        'No',
        QuestionStatus.INACTIVE,
      ],
    ];

    this.appendSheet(workbook, 'Mau_Import', rows);
    return {
      fileName: QUESTION_IMPORT_TEMPLATE_FILE_NAME,
      buffer: xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' }),
    };
  }

  /**
   * Export toàn bộ câu hỏi ra Excel.
   */
  buildExportWorkbook(questions: any[]) {
    const workbook = xlsx.utils.book_new();

    const activeQuestions: any[] = [];
    const inactiveQuestions: any[] = [];

    for (const q of questions) {
      if (
        q.status === QuestionStatus.ACTIVE ||
        String(q.status || '').toLowerCase() === 'active'
      ) {
        activeQuestions.push(q);
      } else {
        inactiveQuestions.push(q);
      }
    }

    const sortFn = (a: any, b: any) => {
      const categoryCompare = String(a.category || '').localeCompare(
        String(b.category || ''),
      );
      if (categoryCompare !== 0) return categoryCompare;
      return Number(a.topicNumber || 0) - Number(b.topicNumber || 0);
    };

    const sortedActive = activeQuestions.sort(sortFn);
    const sortedInactive = inactiveQuestions.sort(sortFn);

    this.appendSheet(
      workbook,
      'ALL_ACTIVE',
      this.buildExportRows(sortedActive),
    );
    this.appendGroupedSheets(workbook, sortedActive, 'topicNumber', 'TOPIC');
    this.appendGroupedSheets(workbook, sortedActive, 'category', 'CAT');

    this.appendSheet(
      workbook,
      'INACTIVE',
      this.buildExportRows(sortedInactive),
    );

    return {
      fileName: QUESTION_EXPORT_FILE_NAME,
      buffer: xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' }),
    };
  }

  /**
   * Parse workbook import với hỗ trợ đa ngôn ngữ.
   */
  parseImportWorkbook(buffer: Buffer, sheetName = '') {
    const workbook = xlsx.read(buffer, { type: 'buffer', cellStyles: true });
    const selectedSheet =
      sheetName && workbook.SheetNames.includes(sheetName)
        ? sheetName
        : workbook.SheetNames[0];
    const worksheet = workbook.Sheets[selectedSheet];
    const rows = xlsx.utils.sheet_to_json<any[]>(worksheet, {
      header: 1,
      raw: false,
      defval: '',
    });

    const headerIndex = this.findHeaderIndex(rows);
    const headerMap = this.buildHeaderMap(rows[headerIndex]);
    const dataRows = rows.slice(headerIndex + 1).map((row, index) => {
      // Đọc translations
      const translations: Record<string, any> = {};
      const languages = Object.values(QuestionLanguage);

      for (const lang of languages) {
        const langMap = headerMap.translations[lang];
        if (!langMap) continue;

        const content = this.readCell(row, langMap.content);
        const optionsText = this.readCell(row, langMap.options);
        const explanation = this.readCell(row, langMap.explanation);

        if (content || optionsText || explanation) {
          translations[lang] = {
            content,
            optionsText,
            explanation,
          };
        }
      }

      return {
        rowNumber: headerIndex + index + 2,
        stt: this.readCell(row, headerMap.stt),
        translations,
        correctKey: this.readCell(row, headerMap.correct),
        isLawUpdating: this.readCell(row, headerMap.isLawUpdating),
        isPriority: this.readCell(row, headerMap.isPriority),
        topicNumber: this.readCell(row, headerMap.topicNumber),
        importFlag: this.readCell(row, headerMap.importFlag),
        status: this.readCell(row, headerMap.status),
      };
    });

    return {
      selectedSheet,
      availableSheets: workbook.SheetNames,
      rows: dataRows,
    };
  }

  parseOptionsCell(value: string) {
    const lines = String(value || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const options = lines.map((line) => {
      const matched = line.match(/^([A-J])[\).:\-]\s*(.+)$/i);
      return matched
        ? { key: matched[1].toUpperCase(), text: matched[2].trim() }
        : null;
    });

    if (options.some((item) => !item)) {
      return {
        options: [],
        error: 'Đáp án phải nhập theo dạng A. Nội dung, mỗi đáp án một dòng.',
      };
    }

    const validOptions = options as Array<{ key: string; text: string }>;
    const keys = validOptions.map((option) => option.key);
    if (new Set(keys).size !== keys.length) {
      return { options: [], error: 'Mã đáp án trong cùng một câu bị trùng.' };
    }

    return { options: validOptions, error: '' };
  }

  private buildExportRows(questions: any[]) {
    return [
      SPREADSHEET_HEADERS,
      ...questions.map((question, index) => {
        // Lấy translations
        let translations: Record<string, any> = {};
        if (question.translations instanceof Map) {
          translations = Object.fromEntries(question.translations.entries());
        } else if (question.translations) {
          translations = question.translations;
        }

        const viTrans = translations['vi'] || {};
        const enTrans = translations['en'] || {};

        const viOptions = Array.isArray(viTrans.answers)
          ? viTrans.answers
          : Array.isArray(question.options)
            ? question.options
            : [];
        const enOptions = Array.isArray(enTrans.answers) ? enTrans.answers : [];

        return [
          index + 1,
          viTrans.content || question.content || '',
          viOptions
            .map((option: any) => `${option.key || option.id}. ${option.text}`)
            .join('\n'),
          viTrans.explanation || question.explanation || '',
          enTrans.content || '',
          enOptions
            .map((option: any) => `${option.key || option.id}. ${option.text}`)
            .join('\n'),
          enTrans.explanation || '',
          question.correctAnswerId || '',
          question.isLawUpdating ? 'Yes' : 'No',
          question.isPriority ? 'Yes' : 'No',
          question.topicNumber ?? '',
          'Yes',
          question.status || QuestionStatus.ACTIVE,
        ];
      }),
    ];
  }

  private appendGroupedSheets(
    workbook: xlsx.WorkBook,
    questions: any[],
    field: string,
    prefix: string,
  ): void {
    const groups = new Map<string, any[]>();
    for (const question of questions) {
      const key = String(question[field] ?? 'EMPTY').toUpperCase();
      groups.set(key, [...(groups.get(key) || []), question]);
    }

    const sortedKeys = Array.from(groups.keys()).sort((a, b) => {
      const numA = Number(a);
      const numB = Number(b);
      if (!isNaN(numA) && !isNaN(numB)) {
        return numA - numB;
      }
      return a.localeCompare(b);
    });

    for (const key of sortedKeys) {
      this.appendSheet(
        workbook,
        this.normalizeSheetName(`${prefix}_${key}`),
        this.buildExportRows(groups.get(key)!),
      );
    }
  }

  private appendSheet(
    workbook: xlsx.WorkBook,
    sheetName: string,
    rows: any[][],
  ) {
    const worksheet = xlsx.utils.aoa_to_sheet(rows);
    worksheet['!cols'] = SHEET_COLUMN_WIDTHS;
    xlsx.utils.book_append_sheet(
      workbook,
      worksheet,
      this.normalizeSheetName(sheetName),
    );
  }

  private findHeaderIndex(rows: any[][]): number {
    const requiredKeys = [
      'vi_content',
      'vi_options',
      'correct',
      'topicNumber',
      'importFlag',
    ];
    for (let index = 0; index < Math.min(rows.length, 120); index += 1) {
      const map = this.buildHeaderMap(rows[index] || []);
      const viMap = map.translations?.['vi'] || {};

      const flatMap = {
        vi_content: viMap.content,
        vi_options: viMap.options,
        correct: map.correct,
        topicNumber: map.topicNumber,
        importFlag: map.importFlag,
      };

      if (requiredKeys.every((key) => Number.isInteger((flatMap as any)[key])))
        return index;
    }

    // Fallback: check old format to avoid throwing error for legacy templates.
    // Mặc định cột cũ vào "vi"
    const legacyRequiredKeys = [
      'content',
      'options',
      'correct',
      'topicNumber',
      'importFlag',
    ];
    for (let index = 0; index < Math.min(rows.length, 120); index += 1) {
      const map = this.buildHeaderMap(rows[index] || [], true);
      const viMap = map.translations?.['vi'] || {};
      const flatMap = {
        content: viMap.content,
        options: viMap.options,
        correct: map.correct,
        topicNumber: map.topicNumber,
        importFlag: map.importFlag,
      };
      if (
        legacyRequiredKeys.every((key) =>
          Number.isInteger((flatMap as any)[key]),
        )
      )
        return index;
    }

    throw new BadRequestException(
      'Không tìm thấy dòng header hợp lệ trong file import. (Yêu cầu các cột: Nội dung, Đáp án, Đáp án đúng, Chuyên đề, Import)',
    );
  }

  private buildHeaderMap(
    row: any[],
    fallbackLegacy = false,
  ): {
    stt?: number;
    correct?: number;
    isLawUpdating?: number;
    isPriority?: number;
    topicNumber?: number;
    importFlag?: number;
    status?: number;
    translations: Record<
      string,
      { content?: number; options?: number; explanation?: number }
    >;
  } {
    const map: any = { translations: { vi: {}, en: {} } };

    row.forEach((cell, index) => {
      const key = this.normalizeHeader(cell);
      if (['stt', 'so thu tu'].includes(key)) map.stt = index;
      if (['dap an dung', 'correct'].includes(key)) map.correct = index;
      if (['sua doi', 'is law updating'].includes(key))
        map.isLawUpdating = index;
      if (['uu tien', 'priority'].includes(key)) map.isPriority = index;
      if (['chuyen de', 'topic'].includes(key)) map.topicNumber = index;
      if (['import', 'nhap'].includes(key)) map.importFlag = index;
      if (['status', 'trang thai'].includes(key)) map.status = index;

      // Xử lý đa ngôn ngữ
      if (
        key.includes('(vi)') ||
        (fallbackLegacy && ['cau hoi', 'noi dung', 'content'].includes(key))
      ) {
        if (key.includes('giai thich') || key.includes('explanation'))
          map.translations['vi'].explanation = index;
        else if (
          key.includes('dap an') ||
          key.includes('options') ||
          (fallbackLegacy && ['dap an', 'options'].includes(key))
        )
          map.translations['vi'].options = index;
        else map.translations['vi'].content = index; // Mặc định là câu hỏi
      } else if (key.includes('(en)')) {
        if (key.includes('giai thich') || key.includes('explanation'))
          map.translations['en'].explanation = index;
        else if (key.includes('dap an') || key.includes('options'))
          map.translations['en'].options = index;
        else map.translations['en'].content = index; // Mặc định là câu hỏi
      }
      // Dành cho template cũ, nếu không có (vi) / (en)
      else if (fallbackLegacy) {
        if (['giai thich', 'explanation'].includes(key))
          map.translations['vi'].explanation = index;
      }
    });

    return map;
  }

  private readCell(row: any[], index?: number): string {
    if (!Number.isInteger(index)) return '';
    return String(row[index as number] ?? '').trim();
  }

  private normalizeHeader(value: unknown): string {
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  private normalizeSheetName(value: string): string {
    return value.replace(/[:\\/?*\[\]]/g, '_').slice(0, 31) || 'Sheet';
  }
}
