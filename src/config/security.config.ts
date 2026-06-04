import { registerAs } from '@nestjs/config';
import { parseInteger } from './env.util';

export interface SecurityConfig {
  throttler: {
    ttl: number;
    limit: number;
  };
  authThrottler: {
    ttl: number;
    limit: number;
  };
  accessTokenBlacklistTtlMs: number;
}

/**
 * Chuẩn hóa toàn bộ cấu hình bảo mật để các nơi dùng chung một nguồn giá trị.
 */
export function resolveSecurityConfig(): SecurityConfig {
  const isProduction = process.env.NODE_ENV === 'production';

  return {
    throttler: {
      ttl: parseInteger(process.env.RATE_LIMIT_TTL_MS, 10 * 60 * 1000),
      limit: parseInteger(
        process.env.RATE_LIMIT_MAX,
        isProduction ? 1000 : 20000,
      ),
    },
    authThrottler: {
      ttl: parseInteger(process.env.AUTH_RATE_LIMIT_TTL_MS, 10 * 60 * 1000),
      limit: parseInteger(
        process.env.AUTH_RATE_LIMIT_MAX,
        isProduction ? 100 : 10000,
      ),
    },
    accessTokenBlacklistTtlMs: parseInteger(
      process.env.ACCESS_TOKEN_BLACKLIST_TTL_MS,
      20 * 60 * 1000,
    ),
  };
}

export default registerAs('security', resolveSecurityConfig);
