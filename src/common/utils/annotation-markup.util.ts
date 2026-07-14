import { sanitizeId } from './text-sanitizer.util';

export interface DecodedAnnotation {
  term: string;
  dictionaryId: string;
  startIndex: number;
  endIndex: number;
}

const MARKUP_REGEX = /(?:\{\{([^{}]+)\}\})|(?:\[\(([^()]+)\)\])/g;
const MARKUP_SEPARATOR = ' - ';

/**
 * Kiểm tra vùng text hợp lệ trước khi gắn marker chú thích.
 */
function isValidRange(
  startIndex: number,
  endIndex: number,
  sourceLength: number,
): boolean {
  return (
    Number.isInteger(startIndex) &&
    Number.isInteger(endIndex) &&
    startIndex >= 0 &&
    endIndex > startIndex &&
    endIndex <= sourceLength
  );
}

/**
 * Đọc nội dung marker dạng {{term - dictionaryId}}.
 */
function parseMarkerPayload(payload = '') {
  const raw = String(payload || '').trim();
  if (!raw) return null;

  const separatorIndex = raw.lastIndexOf(MARKUP_SEPARATOR);
  if (separatorIndex <= 0) return null;

  const term = raw.slice(0, separatorIndex).trim();
  const dictionaryId = raw
    .slice(separatorIndex + MARKUP_SEPARATOR.length)
    .trim();

  if (!term || !dictionaryId) return null;
  return { term, dictionaryId };
}

/**
 * Gắn marker vào text để lưu DB mà vẫn giữ được vị trí annotation.
 */
export function encodeTextWithAnnotationMarkup(
  sourceText = '',
  annotations: DecodedAnnotation[] = [],
): string {
  const source = typeof sourceText === 'string' ? sourceText : '';
  if (!source || !Array.isArray(annotations) || annotations.length === 0) {
    return source;
  }

  // Sắp xếp giảm dần theo startIndex để chèn từ cuối lên đầu,
  // đảm bảo không làm sai lệch các index đứng trước.
  const sorted = [...annotations].sort((a, b) => b.startIndex - a.startIndex);
  let result = source;

  for (const item of sorted) {
    const { startIndex, endIndex, dictionaryId } = item;

    if (isValidRange(startIndex, endIndex, source.length)) {
      const term = source.slice(startIndex, endIndex);
      const marker = `{{${term}${MARKUP_SEPARATOR}${dictionaryId}}}`;
      result = result.slice(0, startIndex) + marker + result.slice(endIndex);
    }
  }

  return result;
}

/**
 * Bóc marker đã lưu trong DB và trả lại text sạch cùng vị trí annotation.
 */
export function decodeTextWithAnnotationMarkup(storedText = '') {
  const raw = typeof storedText === 'string' ? storedText : '';
  if (!raw) return { text: '', annotations: [] as DecodedAnnotation[] };

  const annotations: DecodedAnnotation[] = [];
  let text = '';
  let rawCursor = 0;

  raw.replace(
    MARKUP_REGEX,
    (fullMatch, match1, match2, markerIndexOrOffset, maybeString) => {
      // Nếu dùng cờ /g, replace có tham số thứ n là index của match trong string.
      // Vì regex có 2 group, match1 và match2 sẽ nằm ở arg 1 và 2.
      // Nếu match1 có giá trị thì nó là {{...}}, nếu match2 có giá trị thì nó là [(...)].
      const markerBody = match1 || match2;
      // Tham số thứ tự tiếp theo sau match1, match2 là offset.
      // Lưu ý: với regex n groups, hàm nhận: match, p1, p2, offset, string.
      const markerIndex =
        typeof markerIndexOrOffset === 'number'
          ? markerIndexOrOffset
          : Number(maybeString);

      text += raw.slice(rawCursor, markerIndex);
      const textStart = text.length;

      const parsed = parseMarkerPayload(markerBody);
      if (!parsed) {
        text += fullMatch;
        rawCursor = markerIndex + fullMatch.length;
        return fullMatch;
      }

      text += parsed.term;
      annotations.push({
        term: parsed.term,
        dictionaryId: parsed.dictionaryId,
        startIndex: textStart,
        endIndex: text.length,
      });

      rawCursor = markerIndex + fullMatch.length;
      return fullMatch;
    },
  );

  if (rawCursor < raw.length) {
    text += raw.slice(rawCursor);
  }

  return { text, annotations };
}

/**
 * Gỡ marker thuộc một dictionary, giữ lại text gốc để không mất nội dung.
 */
export function stripAnnotationMarkupByDictionaryId(
  storedText = '',
  dictionaryId = '',
): string {
  const raw = typeof storedText === 'string' ? storedText : '';
  const normalizedDictionaryId = sanitizeId(dictionaryId);
  if (!raw || !normalizedDictionaryId) return raw;

  return raw.replace(MARKUP_REGEX, (fullMatch, match1, match2) => {
    const markerBody = match1 || match2;
    const parsed = parseMarkerPayload(markerBody);
    if (!parsed) return fullMatch;
    return sanitizeId(parsed.dictionaryId) === normalizedDictionaryId
      ? parsed.term
      : fullMatch;
  });
}

/**
 * Đếm marker thuộc dictionary để thống kê cleanup.
 */
export function countAnnotationMarkupByDictionaryId(
  storedText = '',
  dictionaryId = '',
): number {
  const raw = typeof storedText === 'string' ? storedText : '';
  const normalizedDictionaryId = sanitizeId(dictionaryId);
  if (!raw || !normalizedDictionaryId) return 0;

  let count = 0;
  raw.replace(MARKUP_REGEX, (_fullMatch, match1, match2) => {
    const markerBody = match1 || match2;
    const parsed = parseMarkerPayload(markerBody);
    if (parsed && sanitizeId(parsed.dictionaryId) === normalizedDictionaryId) {
      count += 1;
    }
    return '';
  });

  return count;
}
