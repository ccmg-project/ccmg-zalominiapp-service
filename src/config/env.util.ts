/**
 * Tách chuỗi CSV từ biến môi trường thành mảng string.
 *
 * Ví dụ:
 * ALLOWED_ORIGINS=http://localhost:3000,https://app.example.com
 * => ['http://localhost:3000', 'https://app.example.com']
 *
 * Hàm sẽ trim từng phần tử và bỏ phần tử rỗng để tránh truyền config sai xuống runtime.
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
 * Đọc số nguyên từ biến môi trường.
 *
 * Nếu giá trị bị thiếu hoặc không parse được thành số hợp lệ,
 * hàm sẽ trả về fallback.
 */
export function parseInteger(
  value: string | undefined,
  fallback: number,
): number {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Đọc boolean từ biến môi trường.
 *
 * Các giá trị được hiểu là true: true, 1, yes, y.
 * Các giá trị được hiểu là false: false, 0, no, n.
 * Nếu giá trị không hợp lệ thì dùng fallback.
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
 * Chuẩn hóa chuỗi lấy từ biến môi trường.
 *
 * Dùng để loại bỏ khoảng trắng đầu/cuối,
 * tránh lỗi khi cấu hình URL, tên database, NODE_ENV...
 * Nếu giá trị rỗng thì trả về fallback.
 */
export function trimEnv(value: string | undefined, fallback = ''): string {
  return value?.trim() || fallback;
}
