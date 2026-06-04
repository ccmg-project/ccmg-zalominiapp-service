import {
  BadRequestException,
  HttpStatus,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import type { HelmetOptions } from 'helmet';

/**
 * Tạo validation pipe dùng chung để không đăng ký trùng nhiều pipe ở bootstrap.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
    errorHttpStatusCode: HttpStatus.BAD_REQUEST,
    exceptionFactory: (errors) => {
      const messages = errors.flatMap((err) =>
        Object.values(err.constraints ?? {}),
      );

      return new BadRequestException(messages);
    },
  });
}

/**
 * Tạo cấu hình CORS từ env, hỗ trợ cả origin chính xác và wildcard dạng https://*.domain.com.
 */
export function createCorsOptions(configService: ConfigService): CorsOptions {
  const allowedOrigins =
    configService.get<string[]>('cors.allowedOrigins') ?? [];

  return {
    origin: (origin, callback) => {
      if (!origin || isOriginAllowed(origin, allowedOrigins)) {
        callback(null, true);
        return;
      }

      callback(new Error('CORS không cho phép truy cập từ nguồn này.'));
    },
    methods: configService.get<string>('cors.allowedMethods'),
    allowedHeaders: configService.get<string[]>('cors.allowedHeaders'),
    exposedHeaders: configService.get<string[]>('cors.exposedHeaders'),
    credentials: configService.get<boolean>('cors.credentials'),
    preflightContinue: false,
    optionsSuccessStatus: 204,
  };
}

/**
 * Cấu hình Helmet tương đương backend admin cũ, bật CSP chặt hơn khi chạy production.
 */
export function createHelmetOptions(
  configService: ConfigService,
): HelmetOptions {
  const isProduction = configService.get<boolean>('app.isProduction');

  return {
    crossOriginResourcePolicy: false,
    contentSecurityPolicy: isProduction
      ? {
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net'],
            imgSrc: ["'self'", 'data:', 'https:'],
            fontSrc: [
              "'self'",
              'https://cdn.jsdelivr.net',
              'https://fonts.gstatic.com',
            ],
            connectSrc: ["'self'"],
            objectSrc: ["'none'"],
          },
        }
      : false,
  };
}

/**
 * Kiểm tra origin theo danh sách cho phép, có hỗ trợ wildcard ở phần subdomain.
 */
export function isOriginAllowed(
  origin: string,
  allowedOrigins: string[],
): boolean {
  return allowedOrigins.some((allowedOrigin) => {
    if (allowedOrigin === origin) return true;
    if (!allowedOrigin.includes('*.')) return false;

    const pattern = allowedOrigin.replace('*.', '');
    return origin.endsWith(pattern);
  });
}
