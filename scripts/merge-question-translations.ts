/**
 * Merge Vietnamese and English question translation workbooks into the shared
 * multilingual import format.
 *
 * Usage:
 *   npx ts-node -r tsconfig-paths/register scripts/merge-question-translations.ts --vi="input.xlsx" --en="input.xlsx" --vi-sheet="6" --en-sheet="7" --output="bang-chung2.xlsx" --append
 *
 * Optional:
 *   --vi-sheet=Sheet1 or --vi-sheet=5
 *   --en-sheet=Sheet1 or --en-sheet=6
 *   --match=stt|row
 *   --append
 */
import * as fs from 'fs';
import * as path from 'path';
import * as xlsx from 'xlsx';

type SourceRow = {
  rowNumber: number;
  stt: string;
  question: string;
  answers: string;
  correctAnswer: string;
  isLawUpdating: string;
  topic: string;
  explanation: string;
};

type Config = {
  viPath: string;
  enPath: string;
  outputPath: string;
  viSheet?: string;
  enSheet?: string;
  matchMode: 'stt' | 'row';
  append: boolean;
};

const OUTPUT_HEADERS = [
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

const OUTPUT_COLUMN_WIDTHS = [
  { wch: 8 },
  { wch: 60 },
  { wch: 70 },
  { wch: 55 },
  { wch: 60 },
  { wch: 70 },
  { wch: 55 },
  { wch: 14 },
  { wch: 12 },
  { wch: 12 },
  { wch: 12 },
  { wch: 12 },
  { wch: 14 },
];

function readArgument(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv
    .find((argument) => argument.startsWith(prefix))
    ?.slice(prefix.length);
}

function readConfig(): Config {
  const viPath = readArgument('vi');
  const enPath = readArgument('en');
  const outputPath = readArgument('output');
  const matchMode = readArgument('match') || 'stt';

  if (!viPath || !enPath || !outputPath) {
    throw new Error(
      'Missing arguments. Usage: npm run data:merge-question-translations -- --vi=vi.xlsx --en=en.xlsx --output=merged.xlsx',
    );
  }
  if (!['stt', 'row'].includes(matchMode)) {
    throw new Error('--match must be either "stt" or "row"');
  }

  return {
    viPath,
    enPath,
    outputPath,
    viSheet: readArgument('vi-sheet'),
    enSheet: readArgument('en-sheet'),
    matchMode: matchMode as Config['matchMode'],
    append: process.argv.includes('--append'),
  };
}

function cleanString(value: unknown): string {
  return String(value ?? '')
    .normalize('NFC')
    .trim();
}

function normalizeHeader(value: unknown): string {
  return cleanString(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function selectSheet(workbook: xlsx.WorkBook, requestedSheet?: string): string {
  if (!requestedSheet) return workbook.SheetNames[0];
  if (/^\d+$/.test(requestedSheet)) {
    const sheetIndex = Number(requestedSheet) - 1;
    const sheetName = workbook.SheetNames[sheetIndex];
    if (sheetName) return sheetName;
    throw new Error(
      `Sheet number ${requestedSheet} not found. Workbook has ${workbook.SheetNames.length} sheet(s): ${workbook.SheetNames.join(', ')}`,
    );
  }
  if (workbook.SheetNames.includes(requestedSheet)) return requestedSheet;
  throw new Error(
    `Sheet "${requestedSheet}" not found. Available sheets: ${workbook.SheetNames.join(', ')}`,
  );
}

function findHeaderIndex(rows: unknown[][], requiredHeaders: string[]): number {
  for (let index = 0; index < Math.min(rows.length, 100); index += 1) {
    const headerMap = buildHeaderMap(rows[index] || []);
    if (
      requiredHeaders.every((header) => Number.isInteger(headerMap[header]))
    ) {
      return index;
    }
  }

  throw new Error(
    `Cannot find a valid header row. Required columns: ${requiredHeaders.join(', ')}`,
  );
}

function buildHeaderMap(row: unknown[]): Record<string, number> {
  const map: Record<string, number> = {};
  row.forEach((cell, index) => {
    const key = normalizeHeader(cell);
    if (['stt', 'so thu tu'].includes(key)) map.stt = index;
    if (['cau hoi', 'question', 'noi dung'].includes(key)) map.question = index;
    if (['dap an', 'answers', 'answer options'].includes(key))
      map.answers = index;
    if (['dap an dung', 'correct answer'].includes(key))
      map.correctAnswer = index;
    if (['sap het hieu luc', 'sua doi', 'is law updating'].includes(key)) {
      map.isLawUpdating = index;
    }
    if (['chuyen de', 'topic'].includes(key)) map.topic = index;
    if (['chot dap an', 'giai thich', 'explanation'].includes(key)) {
      map.explanation = index;
    }
  });
  return map;
}

function readCell(row: unknown[], index?: number): string {
  if (!Number.isInteger(index)) return '';
  return cleanString(row[index as number]);
}

function readRows(
  filePath: string,
  requestedSheet: string | undefined,
  languageLabel: 'vi' | 'en',
): SourceRow[] {
  const workbook = xlsx.readFile(path.resolve(filePath), {
    cellDates: false,
    cellNF: false,
    cellText: false,
  });
  const sheetName = selectSheet(workbook, requestedSheet);
  const worksheet = workbook.Sheets[sheetName];
  const rows = xlsx.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    raw: false,
    defval: '',
  });
  const requiredHeaders =
    languageLabel === 'vi'
      ? ['stt', 'question', 'answers', 'correctAnswer', 'topic', 'explanation']
      : ['stt', 'question', 'answers', 'explanation'];
  const headerIndex = findHeaderIndex(rows, requiredHeaders);
  const headerMap = buildHeaderMap(rows[headerIndex] || []);

  return rows
    .slice(headerIndex + 1)
    .map((row, index) => ({
      rowNumber: headerIndex + index + 2,
      stt: readCell(row, headerMap.stt),
      question: readCell(row, headerMap.question),
      answers: readCell(row, headerMap.answers),
      correctAnswer: readCell(row, headerMap.correctAnswer),
      isLawUpdating: readCell(row, headerMap.isLawUpdating),
      topic: readCell(row, headerMap.topic),
      explanation: readCell(row, headerMap.explanation),
    }))
    .filter((row) => row.stt || row.question || row.answers || row.explanation);
}

function indexRows(
  rows: SourceRow[],
  matchMode: Config['matchMode'],
): Map<string, SourceRow> {
  const indexedRows = new Map<string, SourceRow>();

  rows.forEach((row, index) => {
    const key = matchMode === 'row' ? String(index + 1) : row.stt;
    if (!key) {
      throw new Error(`Source row ${row.rowNumber} is missing STT`);
    }
    if (indexedRows.has(key)) {
      throw new Error(
        `Duplicate ${matchMode === 'row' ? 'row index' : 'STT'} "${key}"`,
      );
    }
    indexedRows.set(key, row);
  });

  return indexedRows;
}

function normalizeCorrectAnswer(value: string): string {
  return cleanString(value).toUpperCase();
}

function normalizeYesNo(
  value: string,
  defaultValue: 'Yes' | 'No',
): 'Yes' | 'No' {
  const normalized = normalizeHeader(value);
  if (!normalized) return defaultValue;
  if (['true', 'yes', 'y', '1', 'co'].includes(normalized)) return 'Yes';
  if (['false', 'no', 'n', '0', 'khong'].includes(normalized)) return 'No';
  return defaultValue;
}

function buildOutputRows(
  viRows: SourceRow[],
  enRows: SourceRow[],
  matchMode: Config['matchMode'],
): unknown[][] {
  const enByKey = indexRows(enRows, matchMode);
  const outputRows: unknown[][] = [OUTPUT_HEADERS];
  const missingEnglishRows: string[] = [];

  viRows.forEach((viRow, index) => {
    const key = matchMode === 'row' ? String(index + 1) : viRow.stt;
    const enRow = enByKey.get(key);
    if (!enRow) {
      missingEnglishRows.push(
        `${key || '<empty>'} (VI row ${viRow.rowNumber})`,
      );
      return;
    }

    outputRows.push([
      viRow.stt || index + 1,
      viRow.question,
      viRow.answers,
      viRow.explanation,
      enRow.question,
      enRow.answers,
      enRow.explanation,
      normalizeCorrectAnswer(viRow.correctAnswer || enRow.correctAnswer),
      normalizeYesNo(viRow.isLawUpdating, 'No'),
      'No',
      1,
      'Yes',
      'active',
    ]);
    enByKey.delete(key);
  });

  if (missingEnglishRows.length > 0) {
    throw new Error(
      `Missing English rows for: ${missingEnglishRows.slice(0, 20).join(', ')}`,
    );
  }
  if (enByKey.size > 0) {
    throw new Error(
      `English file has rows not found in Vietnamese file: ${Array.from(enByKey.keys()).slice(0, 20).join(', ')}`,
    );
  }

  return outputRows;
}

function trimOutputRow(row: unknown[]): unknown[] {
  const trimmed = row.slice(0, OUTPUT_HEADERS.length);
  while (trimmed.length < OUTPUT_HEADERS.length) trimmed.push('');
  return trimmed;
}

function readExistingOutputRows(outputPath: string): unknown[][] {
  const absoluteOutputPath = path.resolve(outputPath);
  if (!fs.existsSync(absoluteOutputPath)) return [];

  const workbook = xlsx.readFile(absoluteOutputPath, {
    cellDates: false,
    cellNF: false,
    cellText: false,
  });
  const sheetName = workbook.SheetNames.includes('Questions')
    ? 'Questions'
    : workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  if (!worksheet) return [];

  return xlsx.utils
    .sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      raw: false,
      defval: '',
    })
    .map(trimOutputRow)
    .filter((row) => row.some((cell) => cleanString(cell)));
}

function hasOutputHeader(row: unknown[]): boolean {
  return OUTPUT_HEADERS.every(
    (header, index) => normalizeHeader(row[index]) === normalizeHeader(header),
  );
}

function renumberOutputRows(rows: unknown[][]): unknown[][] {
  return rows.map((row, index) => {
    if (index === 0) return OUTPUT_HEADERS;
    return trimOutputRow([index, ...row.slice(1)]);
  });
}

function mergeWithExistingOutput(
  outputPath: string,
  newOutputRows: unknown[][],
  append: boolean,
): unknown[][] {
  if (!append) return newOutputRows;

  const existingRows = readExistingOutputRows(outputPath);
  if (existingRows.length === 0) return renumberOutputRows(newOutputRows);

  if (!hasOutputHeader(existingRows[0])) {
    throw new Error(
      `Existing output file does not match the shared question format: ${path.resolve(outputPath)}`,
    );
  }

  return renumberOutputRows([
    OUTPUT_HEADERS,
    ...existingRows.slice(1),
    ...newOutputRows.slice(1),
  ]);
}

function writeOutput(outputPath: string, rows: unknown[][]): void {
  const workbook = xlsx.utils.book_new();
  const trimmedRows = rows.map(trimOutputRow);
  const worksheet = xlsx.utils.aoa_to_sheet(trimmedRows);
  worksheet['!cols'] = OUTPUT_COLUMN_WIDTHS;
  worksheet['!ref'] = xlsx.utils.encode_range({
    s: { r: 0, c: 0 },
    e: {
      r: Math.max(trimmedRows.length - 1, 0),
      c: OUTPUT_HEADERS.length - 1,
    },
  });
  xlsx.utils.book_append_sheet(workbook, worksheet, 'Questions');
  xlsx.writeFile(workbook, path.resolve(outputPath), { bookType: 'xlsx' });
}

function main(): void {
  const config = readConfig();
  const viRows = readRows(config.viPath, config.viSheet, 'vi');
  const enRows = readRows(config.enPath, config.enSheet, 'en');
  const newOutputRows = buildOutputRows(viRows, enRows, config.matchMode);
  const outputRows = mergeWithExistingOutput(
    config.outputPath,
    newOutputRows,
    config.append,
  );

  writeOutput(config.outputPath, outputRows);

  console.log(
    `${config.append ? 'Appended' : 'Merged'} ${newOutputRows.length - 1} row(s); output now has ${outputRows.length - 1} row(s): ${path.resolve(config.outputPath)}`,
  );
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
