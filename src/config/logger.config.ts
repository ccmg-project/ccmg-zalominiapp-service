import { registerAs } from '@nestjs/config';
import { trimEnv } from './env.util';

export default registerAs('logger', () => ({
  // Cấp độ log được cấu hình tập trung để Winston và các transport dùng thống nhất.
  level: trimEnv(process.env.LOG_LEVEL, 'info'),

  // Địa chỉ Loki dùng để đẩy log tập trung; để trống khi không cần gửi log ra ngoài.
  lokiHost: trimEnv(process.env.LOKI_HOST, 'http://localhost:3100'),

  // Tên ứng dụng gắn vào label log để phân biệt khi nhiều service ghi chung Loki.
  appName: trimEnv(process.env.LOG_APP_NAME, 'ccmg-zalominiapp-service'),
}));
