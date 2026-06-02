import { Injectable, Logger } from '@nestjs/common';
import type { Request } from 'express';

@Injectable()
export class SecurityLoggerService {
  private readonly logger = new Logger(SecurityLoggerService.name);

  /**
   * Ghi nhận đăng nhập thất bại để phục vụ theo dõi rủi ro bảo mật.
   */
  logFailedLogin(request: Request, username: string) {
    this.logger.warn(
      `ĐĂNG_NHẬP_THẤT_BẠI | IP: ${this.getIp(request)} | User: ${username}`,
    );
  }

  /**
   * Ghi nhận đăng nhập thành công của tài khoản quản trị.
   */
  logSuccessfulLogin(request: Request, username: string) {
    this.logger.log(
      `ĐĂNG_NHẬP_THÀNH_CÔNG | IP: ${this.getIp(request)} | User: ${username}`,
    );
  }

  /**
   * Ghi nhận sự kiện đăng xuất khỏi hệ thống quản trị.
   */
  logLogout(request: Request, username: string) {
    this.logger.log(`ĐĂNG_XUẤT | IP: ${this.getIp(request)} | User: ${username}`);
  }

  private getIp(request: Request): string {
    const forwardedFor = request.headers['x-forwarded-for'];
    if (Array.isArray(forwardedFor)) return forwardedFor[0] ?? 'unknown';
    return forwardedFor || request.ip || 'unknown';
  }
}
