import { BadRequestException, Injectable } from '@nestjs/common';
import * as xlsx from 'xlsx';
import { DictionaryRepository } from '../repositories/dictionary.repository';
import {
  DictionaryImportQueueItem,
  DictionaryImportRowResult,
} from './dictionary-import-preview-store.service';
import {
  normalizeMultilineContent,
  normalizeQuestionContent,
  sanitizeId,
} from '../../../common/utils/text-sanitizer.util';

const IMPORT_TEMPLATE_FILE_NAME = 'import_dictionary_template.xlsx';
const IMPORT_TEMPLATE_SHEET_NAME = 'Mau_Import_Tu_Dien';
const DICTIONARY_SPREADSHEET_HEADERS = ['Thuật ngữ', 'Nội dung thuật ngữ'];

interface SpreadsheetRowEntry {
  cells: unknown[];
  excelRowNumber: number;
  isHidden: boolean;
}

@Injectable()
export class DictionaryImportParserService {
  constructor(private readonly dictionaryRepository: DictionaryRepository) {}

  /**
   * Tạo file Excel mẫu để admin nhập danh sách thuật ngữ đúng cấu trúc.
   */
  generateTemplate(): { fileName: string; buffer: Buffer } {
    const workbook = xlsx.utils.book_new();
    const rows = [
      DICTIONARY_SPREADSHEET_HEADERS,
      [
        'khoản 1 Điều 54 Luật Kinh doanh bất động sản 2023',
        'Nội dung định nghĩa mẫu...',
      ],
    ];
    const worksheet = xlsx.utils.aoa_to_sheet(rows);
    xlsx.utils.book_append_sheet(
      workbook,
      worksheet,
      IMPORT_TEMPLATE_SHEET_NAME,
    );

    const buffer = xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    return { fileName: IMPORT_TEMPLATE_FILE_NAME, buffer };
  }

  /**
   * Đọc workbook và chuyển dữ liệu thành preview import có phân loại create/update/skip/error.
   */
  async scanFromSpreadsheet(fileBuffer: Buffer, sheetName = '') {
    if (!fileBuffer || !Buffer.isBuffer(fileBuffer)) {
      throw new BadRequestException('Không tìm thấy dữ liệu file cần import.');
    }

    const workbook = xlsx.read(fileBuffer, {
      type: 'buffer',
      cellStyles: true,
    });
    const sheetNames = workbook.SheetNames || [];
    if (sheetNames.length === 0) {
      throw new BadRequestException('File import không có dữ liệu hợp lệ.');
    }

    const requestedSheetName = sanitizeId(sheetName);
    const candidateSheets = requestedSheetName
      ? [requestedSheetName]
      : sheetNames;
    if (requestedSheetName && !sheetNames.includes(requestedSheetName)) {
      throw new BadRequestException(
        'Sheet đã chọn không tồn tại trong file import.',
      );
    }

    const selected = this.selectDictionaryWorksheet(workbook, candidateSheets);
    const columnIndex = this.detectDictionaryColumns(
      selected.rows,
      selected.headerIndex,
    );
    const existingMap = await this.buildExistingDictionaryMapByTerm();
    const seenTerms = new Set<string>();
    const results: DictionaryImportRowResult[] = [];
    const importQueue: DictionaryImportQueueItem[] = [];

    for (
      let index = selected.headerIndex + 1;
      index < selected.rows.length;
      index += 1
    ) {
      const rowEntry = selected.rows[index];
      if (!rowEntry || rowEntry.isHidden) continue;

      const row = rowEntry.cells;
      const rowIndex = Number.isInteger(rowEntry.excelRowNumber)
        ? rowEntry.excelRowNumber
        : index + 1;
      const rawStt = columnIndex.stt !== undefined ? row[columnIndex.stt] : '';
      const stt = this.getCellText(rawStt) || `Dòng ${rowIndex}`;
      if (row.every((cell) => !this.getCellText(cell))) continue;

      const term = normalizeQuestionContent(row[columnIndex.term]);
      const definition = normalizeMultilineContent(row[columnIndex.definition]);
      const termKey = this.buildDuplicateKey(term);

      if (!term) {
        results.push({
          rowIndex,
          stt,
          status: 'error',
          message: 'Thiếu dữ liệu ở cột "Thuật ngữ".',
        });
        continue;
      }
      if (!definition) {
        results.push({
          rowIndex,
          stt,
          status: 'error',
          message: 'Thiếu dữ liệu ở cột "Nội dung thuật ngữ".',
        });
        continue;
      }
      if (seenTerms.has(termKey)) {
        results.push({
          rowIndex,
          stt,
          status: 'error',
          message: 'Thuật ngữ bị trùng trong cùng file import.',
        });
        continue;
      }
      seenTerms.add(termKey);

      const existing = existingMap.get(termKey);
      if (existing) {
        this.pushExistingTermResult({
          rowIndex,
          stt,
          term,
          definition,
          existing,
          results,
          importQueue,
        });
        continue;
      }

      importQueue.push({
        rowIndex,
        stt,
        action: 'create',
        targetId: '',
        payload: { translations: { vi: { term, definition } } },
      });
      results.push({ rowIndex, stt, status: 'ok', message: 'OK' });
    }

    return {
      selectedSheet: selected.selectedSheetName,
      availableSheets: sheetNames,
      results,
      importQueue,
      summary: {
        total: results.length,
        valid: results.filter((item) => item.status === 'ok').length,
        savable: importQueue.length,
        createReady: importQueue.filter((item) => item.action === 'create')
          .length,
        updateReady: importQueue.filter((item) => item.action === 'update')
          .length,
        warnings: results.filter((item) => item.status === 'warning').length,
        skipped: results.filter((item) => item.status === 'skip').length,
        errors: results.filter((item) => item.status === 'error').length,
      },
    };
  }

  /**
   * Dựng map thuật ngữ hiện có để scan/confirm import so trùng ổn định.
   */
  async buildExistingDictionaryMapByTerm(): Promise<
    Map<string, { id: string; definition: string }>
  > {
    const docs = await this.dictionaryRepository.findForImportDuplicateMap();
    const result = new Map<string, { id: string; definition: string }>();

    docs.forEach((doc: any) => {
      // Map theo bản dịch tiếng Việt mặc định (hoặc tiếng Anh nếu muốn mở rộng)
      const termVi = doc.translations?.vi?.term;
      const definitionVi = doc.translations?.vi?.definition;
      
      if (!termVi) return;
      
      const duplicateKey = this.buildDuplicateKey(termVi);
      if (!duplicateKey || result.has(duplicateKey)) return;
      result.set(duplicateKey, {
        id: sanitizeId(doc._id),
        definition: normalizeMultilineContent(definitionVi),
      });
    });

    return result;
  }

  /**
   * Chọn sheet có dòng header phù hợp nhất trong workbook import.
   */
  private selectDictionaryWorksheet(
    workbook: xlsx.WorkBook,
    candidateSheets: string[],
  ) {
    let rows: SpreadsheetRowEntry[] = [];
    let headerIndex = 0;
    let bestScore = -1;
    let selectedSheetName = candidateSheets[0];

    for (const sheet of candidateSheets) {
      const worksheet = workbook.Sheets[sheet];
      if (!worksheet) continue;

      const sheetRows = this.buildSheetEntries(worksheet);
      if (sheetRows.length === 0) continue;

      const detected = this.detectHeaderIndex(sheetRows);
      if (detected.score > bestScore) {
        bestScore = detected.score;
        headerIndex = detected.index;
        rows = sheetRows;
        selectedSheetName = sheet;
      }
    }

    if (rows.length === 0 || bestScore < 1) {
      throw new BadRequestException(
        'Không tìm thấy dòng tiêu đề phù hợp trong file import.',
      );
    }

    return { rows, headerIndex, selectedSheetName };
  }

  /**
   * Chuyển worksheet thành danh sách dòng, giữ số dòng Excel và trạng thái ẩn.
   */
  private buildSheetEntries(worksheet: xlsx.WorkSheet): SpreadsheetRowEntry[] {
    if (!worksheet?.['!ref']) return [];

    const range = xlsx.utils.decode_range(worksheet['!ref']);
    const hiddenRows = Array.isArray(worksheet['!rows'])
      ? worksheet['!rows']
      : [];
    const rawRows = xlsx.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      defval: '',
    });
    const rows = this.ensureColumnsFromDelimitedSheet(
      Array.isArray(rawRows) ? rawRows : [],
    );

    return rows.map((cells, rowOffset) => {
      const absoluteRowIndex = range.s.r + rowOffset;
      return {
        cells: Array.isArray(cells) ? cells : [],
        excelRowNumber: absoluteRowIndex + 1,
        isHidden: Boolean(hiddenRows[absoluteRowIndex]?.hidden),
      };
    });
  }

  /**
   * Tách file CSV/TSV bị đọc thành một cột duy nhất thành nhiều cột đúng nghĩa.
   */
  private ensureColumnsFromDelimitedSheet(rowSet: unknown[][]): unknown[][] {
    const firstRow = rowSet[0] || [];
    if (firstRow.length !== 1 || typeof firstRow[0] !== 'string') return rowSet;

    const headerText = firstRow[0];
    const delimiter = headerText.includes(';')
      ? ';'
      : headerText.includes('\t')
        ? '\t'
        : null;
    if (!delimiter) return rowSet;

    const expectedLength = headerText.split(delimiter).length;
    return rowSet.map((row) => {
      if (!row || row.length === 0) return [];
      if (row.length > 1) return row;

      const raw = row[0] == null ? '' : String(row[0]);
      const parts = raw.split(delimiter);
      if (parts.length < expectedLength) {
        return [...parts, ...Array(expectedLength - parts.length).fill('')];
      }
      return parts;
    });
  }

  /**
   * Tìm dòng header bằng cách chấm điểm các cột term/definition.
   */
  private detectHeaderIndex(rowSet: SpreadsheetRowEntry[], scanLimit = 200) {
    let bestIndex = 0;
    let bestScore = -1;

    for (
      let index = 0;
      index < Math.min(rowSet.length, scanLimit);
      index += 1
    ) {
      const entry = rowSet[index];
      if (!entry || entry.isHidden) continue;

      let score = 0;
      entry.cells.forEach((cell) => {
        const key = this.normalizeHeader(cell);
        if (this.doesHeaderMatchField(key, 'term')) score += 1;
        if (this.doesHeaderMatchField(key, 'definition')) score += 1;
      });

      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
      if (score >= 2) break;
    }

    return { index: bestIndex, score: bestScore };
  }

  /**
   * Xác định vị trí cột STT, thuật ngữ và định nghĩa từ vùng header đã phát hiện.
   */
  private detectDictionaryColumns(
    rows: SpreadsheetRowEntry[],
    headerIndex: number,
  ): { stt?: number; term: number; definition: number } {
    const columnIndex: { stt?: number; term?: number; definition?: number } =
      {};
    const applyHeaderScan = (row: unknown[]) => {
      row.forEach((header, index) => {
        const key = this.normalizeHeader(header);
        if (!key) return;
        if (
          columnIndex.stt === undefined &&
          this.doesHeaderMatchField(key, 'stt')
        ) {
          columnIndex.stt = index;
        }
        if (
          columnIndex.term === undefined &&
          this.doesHeaderMatchField(key, 'term')
        ) {
          columnIndex.term = index;
        }
        if (
          columnIndex.definition === undefined &&
          this.doesHeaderMatchField(key, 'definition')
        ) {
          columnIndex.definition = index;
        }
      });
    };

    applyHeaderScan(rows[headerIndex]?.cells || []);
    rows.slice(0, Math.min(rows.length, 20)).forEach((entry) => {
      applyHeaderScan(entry?.cells || []);
    });

    const missingColumns: string[] = [];
    if (columnIndex.term === undefined) missingColumns.push('Thuật ngữ');
    if (columnIndex.definition === undefined) {
      missingColumns.push('Nội dung thuật ngữ');
    }
    if (missingColumns.length > 0) {
      throw new BadRequestException(
        `File import thiếu cột bắt buộc: ${missingColumns.join(', ')}.`,
      );
    }

    return {
      stt: columnIndex.stt,
      term: columnIndex.term as number,
      definition: columnIndex.definition as number,
    };
  }

  /**
   * Thêm kết quả preview cho thuật ngữ đã tồn tại trong hệ thống.
   */
  private pushExistingTermResult(input: {
    rowIndex: number;
    stt: string;
    term: string;
    definition: string;
    existing: { id: string; definition: string };
    results: DictionaryImportRowResult[];
    importQueue: DictionaryImportQueueItem[];
  }): void {
    if (!sanitizeId(input.existing.id)) {
      input.results.push({
        rowIndex: input.rowIndex,
        stt: input.stt,
        status: 'error',
        message:
          'Không xác định được ID thuật ngữ hiện có để cập nhật.',
      });
      return;
    }
    if (input.existing.definition === input.definition) {
      input.results.push({
        rowIndex: input.rowIndex,
        stt: input.stt,
        status: 'skip',
        message:
          'Thuật ngữ đã tồn tại và nội dung không đổi, bỏ qua.',
      });
      return;
    }

    input.importQueue.push({
      rowIndex: input.rowIndex,
      stt: input.stt,
      action: 'update',
      targetId: input.existing.id,
      payload: { translations: { vi: { term: input.term, definition: input.definition } } },
    });
    input.results.push({
      rowIndex: input.rowIndex,
      stt: input.stt,
      status: 'warning',
      message:
        'Thuật ngữ đã tồn tại, sẽ cập nhật nội dung khi xác nhận.',
    });
  }

  /**
   * Chuẩn hóa header về ASCII không dấu để nhận các template nhập khác nhau.
   */
  private normalizeHeader(value: unknown): string {
    const rawValue = this.extractHeaderText(value);
    if (!rawValue) return '';

    return String(rawValue)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\uFEFF/g, '')
      .replace(/\u00A0/g, ' ')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, '')
      .trim();
  }

  /**
   * Lấy text header từ cell thường hoặc cell rich text của Excel.
   */
  private extractHeaderText(value: unknown): unknown {
    if (value && typeof value === 'object') {
      const cell = value as {
        text?: string;
        richText?: Array<{ text?: string }>;
      };
      if (typeof cell.text === 'string') return cell.text;
      if (Array.isArray(cell.richText)) {
        return cell.richText.map((item) => item.text || '').join('');
      }
    }

    return value;
  }

  /**
   * So khớp tên cột theo các alias thường gặp từ file cũ.
   */
  private doesHeaderMatchField(
    headerKey: string,
    field: 'stt' | 'term' | 'definition',
  ): boolean {
    const aliases = {
      stt: ['stt', 'sothutu'],
      term: ['thuatngu', 'term'],
      definition: ['noidungthuatngu', 'dinhnghia', 'definition'],
    };

    return aliases[field].some(
      (alias) => headerKey === alias || headerKey.includes(alias),
    );
  }

  /**
   * Đọc text từ cell và loại bỏ ký tự ẩn hay gặp trong file import.
   */
  private getCellText(value: unknown): string {
    if (value == null) return '';
    return String(value)
      .replace(/\uFEFF/g, '')
      .replace(/\u00A0/g, ' ')
      .replace(/[\u200B-\u200D\u2060]/g, '')
      .trim();
  }

  /**
   * Khóa so trùng không phân biệt hoa/thường, thống nhất giữa scan và confirm.
   */
  private buildDuplicateKey(value: unknown): string {
    return normalizeQuestionContent(value).toLowerCase();
  }
}
