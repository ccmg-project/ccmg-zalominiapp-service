import { registerAs } from '@nestjs/config';
import { parseBoolean, parseCsv } from './env.util';

// Danh sách module mặc định cần áp dụng luồng approval nếu APPROVAL_MODULES không được cấu hình.
const DEFAULT_APPROVAL_MODULES = [
  'question',
  'essay',
  'exam',
  'dictionary',
  'topic',
  'lesson',
  'announcement',
];

export default registerAs('approval', () => ({
  // Bật/tắt chức năng approval trên toàn hệ thống.
  // Mặc định tắt nếu APPROVAL_ENABLED không được cấu hình.
  enabled: parseBoolean(process.env.APPROVAL_ENABLED, false),

  // Bật/tắt log/debug riêng cho luồng approval.
  // Mặc định tắt để tránh log thừa ở môi trường bình thường.
  debug: parseBoolean(process.env.APPROVAL_DEBUG, false),

  // Danh sách module áp dụng approval.
  // Đọc từ APPROVAL_MODULES dạng CSV, ví dụ: question,essay,exam.
  // Nếu không cấu hình thì dùng DEFAULT_APPROVAL_MODULES.
  modules: parseCsv(process.env.APPROVAL_MODULES, DEFAULT_APPROVAL_MODULES).map(
    // Chuẩn hóa về lowercase để so sánh module ổn định, tránh lệch do viết hoa/thường.
    (moduleName) => moduleName.toLowerCase(),
  ),
}));