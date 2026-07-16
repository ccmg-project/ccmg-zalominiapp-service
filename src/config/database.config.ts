import { registerAs } from '@nestjs/config';
import { trimEnv } from './env.util';

export default registerAs('database', () => ({
  // Database chính dùng khi app chạy runtime bình thường.
  runtime: {
    // MongoDB connection string chính của service.
    uri: trimEnv(process.env.MONGODB_URL),
  },

  // Database dành riêng cho màn hình Quản lý User (Admin)
  adminUser: {
    uri: trimEnv(process.env.ADMIN_USER_MONGODB_URI),
  },

  // Cấu hình dùng cho luồng transfer/migration dữ liệu giữa 2 database.
  transfer: {
    // MongoDB nguồn để đọc dữ liệu.
    sourceUri: trimEnv(process.env.SOURCE_MONGODB_URL),

    // MongoDB đích để ghi dữ liệu.
    targetUri: trimEnv(process.env.TARGET_MONGODB_URL),
  },

  // Database riêng cho luồng approval.
  approval: {
    // MongoDB connection string của approval service/module.
    uri: trimEnv(process.env.APPROVAL_MONGODB_URI),

    // Tên database lưu dữ liệu approval.
    // Mặc định là ccmg_approval nếu APPROVAL_MONGODB_DB_NAME không được cấu hình.
    dbName: trimEnv(process.env.APPROVAL_MONGODB_DB_NAME, 'ccmg_approval'),

    // Tên database chứa dữ liệu nghiệp vụ gốc mà approval cần tham chiếu.
    // Mặc định là app-ccmg nếu APPROVAL_DATA_MONGODB_DB_NAME không được cấu hình.
    dataDbName: trimEnv(process.env.APPROVAL_DATA_MONGODB_DB_NAME, 'app-ccmg'),
  },

  // Cấu hình MongoDB production, thường dùng cho job/luồng cần truy cập dữ liệu production riêng.
  production: {
    // MongoDB connection string production.
    uri: trimEnv(process.env.PRODUCTION_MONGODB_URI),

    // Tên database production.
    // Mặc định là app-ccmg nếu PRODUCTION_MONGODB_DB_NAME không được cấu hình.
    dbName: trimEnv(process.env.PRODUCTION_MONGODB_DB_NAME, 'app-ccmg'),
  },
}));
