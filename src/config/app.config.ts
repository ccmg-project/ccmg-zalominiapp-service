import { registerAs } from '@nestjs/config';
import { parseBoolean, parseInteger, trimEnv } from './env.util';

export default registerAs('app', () => {
  // Môi trường chạy app: development, staging, production...
  // Mặc định là development nếu NODE_ENV không được cấu hình.
  const nodeEnv = trimEnv(process.env.NODE_ENV, 'development');

  return {
    // Lưu lại môi trường hiện tại để các module khác có thể đọc từ ConfigService.
    nodeEnv,

    // Cờ kiểm tra app có đang chạy production hay không.
    isProduction: nodeEnv === 'production',

    // Cổng chạy server. Mặc định là 8001 nếu PORT không hợp lệ hoặc không tồn tại.
    port: parseInteger(process.env.PORT, 8001),

    // Bật/tắt Swagger.
    // Mặc định bật ở môi trường khác production, tắt ở production.
    swaggerEnabled: parseBoolean(
      process.env.SWAGGER_ENABLED,
      nodeEnv !== 'production',
    ),

    // Giới hạn dung lượng JSON body request.
    // Mặc định là 1mb nếu JSON_BODY_LIMIT không được cấu hình.
    jsonBodyLimit: trimEnv(process.env.JSON_BODY_LIMIT, '1mb'),

    // Cấu hình Puppeteer dùng khi render PDF, để trống thì dùng executable mặc định của package.
    puppeteer: {
      executablePath:
        trimEnv(process.env.PUPPETEER_EXECUTABLE_PATH) || undefined,
    },
  };
});
