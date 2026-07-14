import { registerAs } from '@nestjs/config';
import { parseInteger } from './env.util';

export interface SecurityConfig {
  // Rate limit chung cho toàn bộ API.
  throttler: {
    // Thời gian cửa sổ rate limit, tính bằng milliseconds.
    ttl: number;

    // Số request tối đa được phép trong mỗi cửa sổ ttl.
    limit: number;
  };

  // Rate limit riêng cho các API nhạy cảm như login/register/refresh token.
  authThrottler: {
    // Thời gian cửa sổ rate limit cho nhóm auth, tính bằng milliseconds.
    ttl: number;

    // Số request tối đa cho nhóm auth trong mỗi cửa sổ ttl.
    limit: number;
  };

  // Thời gian giữ access token trong blacklist sau khi logout/revoke, tính bằng milliseconds.
  accessTokenBlacklistTtlMs: number;
}

/**
 * Chuẩn hóa toàn bộ cấu hình bảo mật để các nơi dùng chung một nguồn giá trị.
 *
 * Các giá trị được đọc từ biến môi trường, nếu thiếu thì dùng default khác nhau
 * giữa production và môi trường dev để tránh rate limit quá chặt khi phát triển.
 */
export function resolveSecurityConfig(): SecurityConfig {
  const isProduction = process.env.NODE_ENV === 'production';

  return {
    // Rate limit mặc định cho request API thông thường.
    throttler: {
      // Mặc định 10 phút.
      ttl: parseInteger(process.env.RATE_LIMIT_TTL_MS, 10 * 60 * 1000),

      // Production giới hạn thấp hơn, dev mở rộng hơn để dễ test.
      limit: parseInteger(
        process.env.RATE_LIMIT_MAX,
        isProduction ? 1000 : 20000,
      ),
    },

    // Rate limit riêng cho các endpoint xác thực.
    authThrottler: {
      // Mặc định 10 phút.
      ttl: parseInteger(process.env.AUTH_RATE_LIMIT_TTL_MS, 10 * 60 * 1000),

      // Auth endpoint nhạy cảm hơn nên production giới hạn thấp hơn rate limit chung.
      limit: parseInteger(
        process.env.AUTH_RATE_LIMIT_MAX,
        isProduction ? 100 : 10000,
      ),
    },

    // TTL blacklist access token sau logout/revoke.
    // Mặc định 20 phút, thường nên khớp hoặc dài hơn thời gian sống access token.
    accessTokenBlacklistTtlMs: parseInteger(
      process.env.ACCESS_TOKEN_BLACKLIST_TTL_MS,
      20 * 60 * 1000,
    ),
  };
}

// Đăng ký nhóm config `security` để có thể đọc bằng ConfigService:
// configService.get('security.throttler.limit')
export default registerAs('security', resolveSecurityConfig);
