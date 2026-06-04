import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Cache } from 'cache-manager';
import { createHash } from 'crypto';

@Injectable()
export class AccessTokenBlacklistService {
  private readonly cachePrefix = 'auth:blacklist:access:';

  constructor(
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Đưa access token vào blacklist theo TTL còn lại của token để chặn dùng lại sau logout.
   */
  async add(token?: string): Promise<void> {
    if (!token) return;

    const ttlMs = this.resolveTokenTtl(token);
    if (ttlMs <= 0) return;

    await this.cacheManager.set(this.getCacheKey(token), true, ttlMs);
  }

  /**
   * Kiểm tra token đã bị thu hồi chưa trước khi guard cho phép request đi tiếp.
   */
  async has(token: string): Promise<boolean> {
    const value = await this.cacheManager.get<boolean>(this.getCacheKey(token));
    return value === true;
  }

  /**
   * Hash token trước khi lưu cache để không giữ token thô trong bộ nhớ.
   */
  private getCacheKey(token: string): string {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    return `${this.cachePrefix}${tokenHash}`;
  }

  /**
   * Ưu tiên dùng exp trong JWT; fallback giữ tương thích với blacklist cũ của admin BE.
   */
  private resolveTokenTtl(token: string): number {
    const expiresAt = this.decodeExpiresAt(token);
    if (expiresAt) {
      return Math.max(expiresAt * 1000 - Date.now(), 0);
    }

    return (
      this.configService.get<number>('security.accessTokenBlacklistTtlMs') ??
      20 * 60 * 1000
    );
  }

  /**
   * Decode payload không thay thế bước verify chữ ký; guard vẫn verify token như bình thường.
   */
  private decodeExpiresAt(token: string): number | null {
    try {
      const [, payload] = token.split('.');
      if (!payload) return null;

      const decoded = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8'),
      ) as { exp?: number };

      return typeof decoded.exp === 'number' ? decoded.exp : null;
    } catch {
      return null;
    }
  }
}
