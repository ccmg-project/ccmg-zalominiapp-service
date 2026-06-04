import { applyDecorators } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { resolveSecurityConfig } from 'src/config/security.config';

/**
 * Áp giới hạn request riêng cho auth để giảm rủi ro brute force đăng nhập.
 */
export function AuthRateLimit() {
  return applyDecorators(
    Throttle({
      default: {
        limit: () => resolveSecurityConfig().authThrottler.limit,
        ttl: () => resolveSecurityConfig().authThrottler.ttl,
      },
    }),
  );
}
