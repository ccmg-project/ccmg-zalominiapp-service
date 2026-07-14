import {
  BadRequestException,
  HttpStatus,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import type { HelmetOptions } from 'helmet';

/**
 * Tạo ValidationPipe dùng chung cho toàn app.
 *
 * Pipe này giúp validate DTO, tự transform dữ liệu request,
 * loại bỏ field không khai báo trong DTO và trả lỗi 400 khi dữ liệu không hợp lệ.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    // Chỉ giữ lại các field có khai báo decorator trong DTO.
    whitelist: true,

    // Nếu request gửi field ngoài DTO thì báo lỗi thay vì âm thầm bỏ qua.
    forbidNonWhitelisted: true,

    // Tự chuyển plain object từ request thành class DTO.
    transform: true,

    // Cho phép tự convert kiểu dữ liệu cơ bản, ví dụ query string "1" thành number.
    transformOptions: { enableImplicitConversion: true },

    // Lỗi validate trả về HTTP 400 Bad Request.
    errorHttpStatusCode: HttpStatus.BAD_REQUEST,

    // Gom message lỗi validate thành một mảng rồi trả về BadRequestException.
    exceptionFactory: (errors) => {
      console.error('Validation Errors:', JSON.stringify(errors, null, 2));
      const flattenErrors = (errs: any[]): string[] => {
        return errs.flatMap((err) => {
          if (err.children && err.children.length > 0) {
            return flattenErrors(err.children);
          }
          return Object.values(err.constraints || {});
        });
      };
      return new BadRequestException(flattenErrors(errors));
    },
  });
}

/**
 * Tạo cấu hình CORS từ ConfigService.
 *
 * CORS quyết định frontend/domain nào được phép gọi API.
 * Danh sách origin, methods, headers... được lấy từ nhóm config `cors`.
 */
export function createCorsOptions(configService: ConfigService): CorsOptions {
  const allowedOrigins =
    configService.get<string[]>('cors.allowedOrigins') ?? [];

  return {
    // Kiểm tra origin request có nằm trong danh sách được phép hay không.
    origin: (origin, callback) => {
      // Cho phép request không có origin, ví dụ server-to-server, Postman, curl.
      if (!origin || isOriginAllowed(origin, allowedOrigins)) {
        callback(null, true);
        return;
      }

      callback(new Error('CORS không cho phép truy cập từ nguồn này.'));
    },

    // Các HTTP method được phép gọi cross-origin.
    methods: configService.get<string>('cors.allowedMethods'),

    // Các request header frontend được phép gửi lên API.
    allowedHeaders: configService.get<string[]>('cors.allowedHeaders'),

    // Các response header frontend được phép đọc.
    exposedHeaders: configService.get<string[]>('cors.exposedHeaders'),

    // Cho phép gửi cookie/authorization credentials nếu được cấu hình.
    credentials: configService.get<boolean>('cors.credentials'),

    // Không chuyển tiếp preflight request vào route handler.
    preflightContinue: false,

    // Status trả về cho request OPTIONS thành công.
    optionsSuccessStatus: 204,
  };
}

/**
 * Tạo cấu hình Helmet.
 *
 * Helmet thêm các HTTP security headers cho API.
 * Ở production bật Content Security Policy chặt hơn,
 * còn môi trường dev tắt CSP để tránh vướng Swagger hoặc công cụ debug.
 */
export function createHelmetOptions(
  configService: ConfigService,
): HelmetOptions {
  const isProduction = configService.get<boolean>('app.isProduction');

  return {
    // Tắt CORP để tránh chặn tài nguyên cross-origin trong một số luồng tích hợp.
    crossOriginResourcePolicy: false,

    // Chỉ bật CSP ở production.
    contentSecurityPolicy: isProduction
      ? {
          directives: {
            // Mặc định chỉ cho load tài nguyên cùng origin.
            defaultSrc: ["'self'"],

            // Script chỉ được load từ chính backend/app.
            scriptSrc: ["'self'"],

            // Cho phép inline style và CDN jsDelivr, thường cần cho Swagger/UI assets.
            styleSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net'],

            // Ảnh được phép từ cùng origin, data URI và HTTPS.
            imgSrc: ["'self'", 'data:', 'https:'],

            // Font được phép từ cùng origin, jsDelivr và Google Fonts.
            fontSrc: [
              "'self'",
              'https://cdn.jsdelivr.net',
              'https://fonts.gstatic.com',
            ],

            // API/websocket/fetch chỉ gọi về cùng origin.
            connectSrc: ["'self'"],

            // Chặn plugin/object như Flash, PDF embed không mong muốn.
            objectSrc: ["'none'"],
          },
        }
      : false,
  };
}

/**
 * Kiểm tra origin có được phép truy cập API hay không.
 *
 * Hỗ trợ 2 kiểu:
 * - Match chính xác: https://admin.example.com
 * - Wildcard subdomain: https://*.example.com
 */
export function isOriginAllowed(
  origin: string,
  allowedOrigins: string[],
): boolean {
  return allowedOrigins.some((allowedOrigin) => {
    // Cho phép nếu origin khớp chính xác.
    if (allowedOrigin === origin) return true;

    // Nếu config không có wildcard thì không xử lý tiếp.
    if (!allowedOrigin.includes('*.')) return false;

    // Với wildcard, bỏ phần "*." rồi kiểm tra origin có kết thúc bằng domain đó không.
    const pattern = allowedOrigin.replace('*.', '');
    return origin.endsWith(pattern);
  });
}
