/**
 * Chuẩn hóa nội dung một dòng để so trùng ổn định giữa nhập tay, import và TTS.
 */
export function normalizeQuestionContent(value: unknown): string {
  const raw = value == null ? '' : String(value);

  return raw
    .normalize('NFC')
    .replace(/\\[nrt]/gi, ' ')
    .replace(/\*/g, ' ')
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Chuẩn hóa nội dung nhiều dòng, giữ xuống dòng thật nhưng loại bỏ ký tự ẩn.
 */
export function normalizeMultilineContent(value: unknown): string {
  const raw = value == null ? '' : String(value);

  return raw
    .normalize('NFC')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .trim();
}

/**
 * Chuẩn hóa HTML nhập từ trình soạn thảo, giữ nguyên cấu trúc thẻ nhưng loại bỏ ký tự ẩn gây sai lệch khi lưu.
 */
export function normalizeHtmlContent(value: unknown): string {
  const raw = value == null ? '' : String(value);

  return raw
    .normalize('NFC')
    .replace(/\u00A0/g, ' ')
    .replace(/&(nbsp|#160|#xA0);/gi, ' ')
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '');
}

/**
 * Viết hoa ký tự đầu tiên theo locale tiếng Việt để thống nhất đáp án.
 */
export function capitalizeFirstCharacter(value: unknown): string {
  const text = value == null ? '' : String(value);
  if (!text) return '';

  const chars = Array.from(text);
  const [firstChar, ...restChars] = chars;
  return `${firstChar.toLocaleUpperCase('vi-VN')}${restChars.join('')}`;
}

/**
 * Escape chuỗi để dùng an toàn trong RegExp.
 */
export function escapeRegex(value: unknown): string {
  return String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Chuyển nhiều dạng ObjectId/id về string để so sánh nhất quán.
 */
export function sanitizeId(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value).trim();
  }

  if (typeof value === 'object') {
    const maybeObjectId = value as {
      toHexString?: () => string;
      toString?: () => string;
    };
    if (typeof maybeObjectId.toHexString === 'function') {
      return maybeObjectId.toHexString().trim();
    }
    if (typeof maybeObjectId.toString === 'function') {
      const normalized = maybeObjectId.toString().trim();
      return normalized === '[object Object]' ? '' : normalized;
    }
  }

  return '';
}
