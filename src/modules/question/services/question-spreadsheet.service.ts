import { BadRequestException, Injectable } from '@nestjs/common';
import * as xlsx from 'xlsx';
import { QuestionStatus } from '../schemas/question.schema';

export const QUESTION_IMPORT_TEMPLATE_FILE_NAME =
  'import_qbroker_template.xlsx';
export const QUESTION_EXPORT_FILE_NAME = 'export_qbroker_questions.xlsx';

const SPREADSHEET_HEADERS = [
  'STT',
  'Câu Hỏi',
  'Đáp án',
  'Đáp án đúng',
  'Giải thích',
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
  { wch: 14 },
  { wch: 50 },
  { wch: 12 },
  { wch: 12 },
  { wch: 12 },
  { wch: 12 },
  { wch: 14 },
];

@Injectable()
export class QuestionSpreadsheetService {
  /**
   * Tạo file mẫu import theo đúng header BE cũ để admin có thể dùng lại file hiện tại.
   */
  buildImportTemplate() {
    const workbook = xlsx.utils.book_new();
    const rows = [
      SPREADSHEET_HEADERS,
      [
        1,
        'Nội dung câu hỏi mẫu?',
        'A. Đáp án thứ nhất\nB. Đáp án thứ hai\nC. Đáp án thứ ba',
        'A',
        'Giải thích ngắn cho câu hỏi.',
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
        'B',
        '',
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
   * Export toàn bộ câu hỏi theo category, topic và status để admin lọc lại trên Excel.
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

    this.appendSheet(workbook, 'ALL_ACTIVE', this.buildExportRows(sortedActive));
    this.appendGroupedSheets(workbook, sortedActive, 'topicNumber', 'TOPIC');
    this.appendGroupedSheets(workbook, sortedActive, 'category', 'CAT');
    
    this.appendSheet(workbook, 'INACTIVE', this.buildExportRows(sortedInactive));

    return {
      fileName: QUESTION_EXPORT_FILE_NAME,
      buffer: xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' }),
    };
  }

  /**
   * Parse workbook import, tự tìm header để không phụ thuộc vị trí dòng đầu tiên.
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
    const dataRows = rows.slice(headerIndex + 1).map((row, index) => ({
      rowNumber: headerIndex + index + 2,
      stt: this.readCell(row, headerMap.stt),
      content: this.readCell(row, headerMap.content),
      optionsText: this.readCell(row, headerMap.options),
      correctKey: this.readCell(row, headerMap.correct),
      explanation: this.readCell(row, headerMap.explanation),
      isLawUpdating: this.readCell(row, headerMap.isLawUpdating),
      isPriority: this.readCell(row, headerMap.isPriority),
      topicNumber: this.readCell(row, headerMap.topicNumber),
      importFlag: this.readCell(row, headerMap.importFlag),
      status: this.readCell(row, headerMap.status),
    }));

    return { selectedSheet, availableSheets: workbook.SheetNames, rows: dataRows };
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
        const options = Array.isArray(question.options) ? question.options : [];
        const correctOption = options.find((option: any) => option.isCorrect);
        return [
          index + 1,
          question.content || '',
          options
            .map((option: any) => `${option.key}. ${option.text}`)
            .join('\n'),
          correctOption?.key || '',
          question.explanation || '',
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
      'content',
      'options',
      'correct',
      'topicNumber',
      'importFlag',
    ];
    for (let index = 0; index < Math.min(rows.length, 120); index += 1) {
      const map = this.buildHeaderMap(rows[index] || []);
      if (requiredKeys.every((key) => Number.isInteger(map[key]))) return index;
    }
    throw new BadRequestException(
      'Không tìm thấy dòng header hợp lệ trong file import.',
    );
  }

  private buildHeaderMap(row: any[]): Record<string, number> {
    const map: Record<string, number> = {};
    row.forEach((cell, index) => {
      const key = this.normalizeHeader(cell);
      if (['stt', 'so thu tu'].includes(key)) map.stt = index;
      if (['cau hoi', 'noi dung', 'content'].includes(key)) map.content = index;
      if (['dap an', 'options'].includes(key)) map.options = index;
      if (['dap an dung', 'correct'].includes(key)) map.correct = index;
      if (['giai thich', 'explanation'].includes(key)) map.explanation = index;
      if (['sua doi', 'is law updating'].includes(key))
        map.isLawUpdating = index;
      if (['uu tien', 'priority'].includes(key)) map.isPriority = index;
      if (['chuyen de', 'topic'].includes(key)) map.topicNumber = index;
      if (['import', 'nhap'].includes(key)) map.importFlag = index;
      if (['status', 'trang thai'].includes(key)) map.status = index;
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
