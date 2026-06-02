const PHONE_SANITIZE_PATTERN = /[\s()-]/g;
const PHONE_LOCAL_PATTERN = /^0\d{9,10}$/;

/**
 * Chuẩn hóa số điện thoại Việt Nam về dạng nội bộ bắt đầu bằng số 0.
 */
export function normalizeVietnamPhoneNumber(value?: string | null): string {
  if (value === undefined || value === null) return '';

  const rawValue = value.toString().trim();
  if (!rawValue) return '';

  const sanitizedValue = rawValue.replace(PHONE_SANITIZE_PATTERN, '');
  if (!sanitizedValue) return '';

  if (sanitizedValue.startsWith('+84')) {
    return `0${sanitizedValue.slice(3)}`;
  }

  if (sanitizedValue.startsWith('84')) {
    return `0${sanitizedValue.slice(2)}`;
  }

  return sanitizedValue;
}

/**
 * Kiểm tra số điện thoại Việt Nam theo chuẩn lưu trữ nội bộ.
 */
export function isValidVietnamPhoneNumber(value?: string | null): boolean {
  const normalizedValue = normalizeVietnamPhoneNumber(value);
  if (!normalizedValue) return true;
  return PHONE_LOCAL_PATTERN.test(normalizedValue);
}
