import type { Request } from 'express';

/**
 * Lấy bearer token từ header Authorization theo chuẩn "Bearer <token>".
 */
export function extractBearerToken(request: Request): string | undefined {
  const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
  return scheme === 'Bearer' && token ? token : undefined;
}

/**
 * Lấy token từ cookie thủ công để không bắt buộc toàn app dùng cookie-parser.
 */
export function extractCookieToken(
  request: Request,
  cookieName: string,
): string | undefined {
  const cookies = request.headers.cookie?.split(';') ?? [];
  const matchedCookie = cookies.find((cookie) =>
    cookie.trim().startsWith(`${cookieName}=`),
  );
  if (!matchedCookie) return undefined;

  return decodeURIComponent(matchedCookie.split('=').slice(1).join('='));
}

/**
 * Lấy access token theo thứ tự ưu tiên: bearer token trước, cookie admin sau.
 */
export function extractAccessTokenFromRequest(
  request: Request,
): string | undefined {
  return (
    extractBearerToken(request) || extractCookieToken(request, 'accessToken')
  );
}
