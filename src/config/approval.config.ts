import { registerAs } from '@nestjs/config';
import { ChangeModule } from '../modules/approval/constants/approval.constants';
import { parseBoolean, parseCsv } from './env.util';

const DEFAULT_APPROVAL_MODULES = Object.values(ChangeModule);
const APPROVAL_MODULE_SET = new Set<string>(DEFAULT_APPROVAL_MODULES);

const normalizeApprovalModules = (value?: string): string[] =>
  parseCsv(value, DEFAULT_APPROVAL_MODULES)
    .map((moduleName) => moduleName.toLowerCase())
    // Chỉ nhận module có handler chính thức để tránh bật nhầm luồng approval không tồn tại.
    .filter((moduleName) => APPROVAL_MODULE_SET.has(moduleName));

export default registerAs('approval', () => ({
  // Bật hoặc tắt toàn bộ cơ chế approval theo môi trường triển khai.
  enabled: parseBoolean(process.env.APPROVAL_ENABLED, false),

  // Giữ debug riêng cho approval để tránh log thừa ở môi trường bình thường.
  debug: parseBoolean(process.env.APPROVAL_DEBUG, false),

  // Chuẩn hóa danh sách module và bỏ qua giá trị không thuộc hệ approval hiện tại.
  modules: normalizeApprovalModules(process.env.APPROVAL_MODULES),
}));
