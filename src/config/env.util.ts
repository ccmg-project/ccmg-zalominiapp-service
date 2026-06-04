/**
 * Tách danh sách cấu hình dạng chuỗi, loại bỏ phần tử rỗng để tránh truyền giá trị sai xuống runtime.
 */
export function parseCsv(
  value: string | undefined,
  fallback: string[] = [],
): string[] {
  if (!value?.trim()) return fallback;

  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Đọc số nguyên từ biến môi trường, dùng fallback khi giá trị thiếu hoặc không hợp lệ.
 */
export function parseInteger(
  value: string | undefined,
  fallback: number,
): number {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Đọc boolean từ biến môi trường theo các giá trị thường dùng trong file .env.
 */
export function parseBoolean(
  value: string | undefined,
  fallback = false,
): boolean {
  if (typeof value !== 'string') return fallback;

  const normalized = value.trim().toLowerCase();
  if (['true', '1', 'yes', 'y'].includes(normalized)) return true;
  if (['false', '0', 'no', 'n'].includes(normalized)) return false;

  return fallback;
}

/**
 * Chuẩn hóa chuỗi để các cấu hình URL không bị lệch vì khoảng trắng.
 */
export function trimEnv(value: string | undefined, fallback = ''): string {
  return value?.trim() || fallback;
}
