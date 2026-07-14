import type { Response } from 'express';

export interface AdminCookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'lax' | 'none';
  path: string;
  maxAge?: number;
}

/**
 * Đọc cookie thủ công để không phụ thuộc thêm middleware cookie-parser.
 */
export function parseCookieHeader(
  cookieHeader?: string,
): Record<string, string> {
  if (!cookieHeader) return {};

  return cookieHeader
    .split(';')
    .reduce<Record<string, string>>((cookies, item) => {
      const [rawKey, ...rawValue] = item.split('=');
      const key = rawKey?.trim();
      if (!key) return cookies;

      cookies[key] = decodeURIComponent(rawValue.join('=').trim());
      return cookies;
    }, {});
}

/**
 * Ghi access token và refresh token vào HTTP-only cookie cho admin frontend.
 */
export function setAdminAuthCookies(
  response: Response,
  tokens: { accessToken: string; refreshToken: string },
  options: {
    baseOptions: AdminCookieOptions;
    accessMaxAge: number;
    refreshMaxAge: number;
  },
) {
  response.cookie('accessToken', tokens.accessToken, {
    ...options.baseOptions,
    maxAge: options.accessMaxAge,
  });

  response.cookie('refreshToken', tokens.refreshToken, {
    ...options.baseOptions,
    maxAge: options.refreshMaxAge,
  });
}

/**
 * Xóa cookie xác thực admin ở cùng path và sameSite với lúc ghi cookie.
 */
export function clearAdminAuthCookies(
  response: Response,
  baseOptions: AdminCookieOptions,
) {
  response.clearCookie('accessToken', baseOptions);
  response.clearCookie('refreshToken', baseOptions);
}
