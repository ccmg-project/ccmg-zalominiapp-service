import { Injectable, Logger } from '@nestjs/common';
import type { Request } from 'express';

@Injectable()
export class SecurityLoggerService {
  private readonly logger = new Logger(SecurityLoggerService.name);

  /**
   * Ghi nhận đăng nhập thất bại để theo dõi rủi ro dò mật khẩu.
   */
  logFailedLogin(request: Request, username: string) {
    this.logger.warn(
      `ĐĂNG_NHẬP_THẤT_BẠI | IP: ${this.getIp(request)} | User: ${username}`,
    );
  }

  /**
   * Ghi nhận đăng nhập thành công để phục vụ truy vết phiên quản trị.
   */
  logSuccessfulLogin(request: Request, username: string) {
    this.logger.log(
      `ĐĂNG_NHẬP_THÀNH_CÔNG | IP: ${this.getIp(request)} | User: ${username}`,
    );
  }

  /**
   * Ghi nhận sự kiện đăng xuất khỏi hệ thống.
   */
  logLogout(request: Request, username: string) {
    this.logger.log(
      `ĐĂNG_XUẤT | IP: ${this.getIp(request)} | User: ${username}`,
    );
  }

  /**
   * Ghi nhận token không hợp lệ hoặc token đã bị thu hồi.
   */
  logInvalidToken(request: Request) {
    this.logger.warn(
      `TOKEN_KHÔNG_HỢP_LỆ | IP: ${this.getIp(request)} | Path: ${request.path}`,
    );
  }

  /**
   * Ghi nhận IP vượt giới hạn request để hỗ trợ điều tra brute force.
   */
  logRateLimitHit(request: Request) {
    this.logger.warn(
      `VƯỢT_GIỚI_HẠN_REQUEST | IP: ${this.getIp(request)} | Path: ${request.path}`,
    );
  }

  private getIp(request: Request): string {
    const forwardedFor = request.headers['x-forwarded-for'];
    if (Array.isArray(forwardedFor)) return forwardedFor[0] ?? 'unknown';
    return forwardedFor || request.ip || 'unknown';
  }
}
