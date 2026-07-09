import { registerAs } from '@nestjs/config';
import { parseCsv } from './env.util';

// Danh sách origin mặc định được phép gọi API khi ALLOWED_ORIGINS không được cấu hình.
// Bao gồm local dev, ngrok tunnel, Zalo H5 và domain frontend deploy.
const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://localhost:5173',
  'https://*.ngrok-free.dev',
  'https://*.ngrok.io',
  'https://h5.zdn.vn',
  'https://app-ccmg-zalo.netlify.app',
  'https://ccmg-admin.automationland.vn',
  'http://localhost:8001',
];

// Danh sách request header mặc định frontend được phép gửi lên API.
const DEFAULT_ALLOWED_HEADERS = [
  'Content-Type',
  'Accept',
  'Authorization',
  'X-Requested-With',

  // Header dùng để bỏ qua warning page của ngrok khi test qua tunnel.
  'ngrok-skip-browser-warning',

  // Header custom chứa access token từ Zalo nếu frontend gửi token theo header riêng.
  'zalo-access-token',
];

export default registerAs('cors', () => ({
  // Danh sách origin được phép gọi API.
  // Có thể override bằng ALLOWED_ORIGINS dạng CSV, ví dụ:
  // http://localhost:3000,https://app.example.com,https://*.ngrok.io
  allowedOrigins: parseCsv(
    process.env.ALLOWED_ORIGINS,
    DEFAULT_ALLOWED_ORIGINS,
  ),

  // Các HTTP method được phép gọi cross-origin.
  allowedMethods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',

  // Các request header được phép gửi trong CORS request.
  // Có thể override bằng ALLOWED_HEADERS dạng CSV.
  allowedHeaders: parseCsv(
    process.env.ALLOWED_HEADERS,
    DEFAULT_ALLOWED_HEADERS,
  ),

  // Các response header mà browser được phép expose cho frontend đọc.
  exposedHeaders: parseCsv(process.env.EXPOSED_HEADERS, ['Authorization']),

  // Cho phép gửi credentials như cookie hoặc Authorization header trong CORS request.
  credentials: true,
}));
