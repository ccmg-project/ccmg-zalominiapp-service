import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { UserRepository } from 'src/modules/user/repositories/user.repository';
import { UserDocument, UserStatus } from 'src/modules/user/schemas/user.schema';
import { TokenPair } from 'src/modules/auth/interfaces/auth.interface';
import { AdminCookieOptions } from '../utils/admin-cookie.util';
import { AdminLoginRequestDto } from '../dto/admin-login.request.dto';
import {
  AuthTokenContext,
  AuthTokenOptions,
  AuthTokenService,
} from 'src/modules/auth/services/auth-token.service';
import { AccessTokenBlacklistService } from 'src/common/security/access-token-blacklist.service';

export interface AdminSessionUser {
  id: string;
  username: string;
  displayName: string;
  roles: string[];
  isActive: boolean;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

@Injectable()
export class AdminAuthService {
  private readonly allowedAdminRoles = ['admin', 'law'];

  constructor(
    private readonly userRepository: UserRepository,
    private readonly authTokenService: AuthTokenService,
    private readonly accessTokenBlacklist: AccessTokenBlacklistService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Xác thực tài khoản quản trị và cấp token cookie.
   */
  async login(dto: AdminLoginRequestDto): Promise<{
    user: AdminSessionUser;
    tokens: TokenPair;
  }> {
    const user = await this.userRepository.findByUsernameOrEmail(dto.username);
    if (!user) {
      this.throwLoginError(
        'Không tìm thấy tài khoản theo username hoặc email.',
      );
    }

    if (!user.password) {
      this.throwLoginError('Tài khoản chưa có mật khẩu đăng nhập.');
    }

    if (user.status === UserStatus.INACTIVE) {
      this.throwLoginError('Tài khoản đã bị vô hiệu hóa.');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.password);
    if (!isPasswordValid) {
      this.throwLoginError('Mật khẩu không chính xác.');
    }

    const roles = await this.getRoleNames(user._id.toString());
    this.ensureAdminRole(roles);

    const tokens = await this.authTokenService.issueTokenPair(
      user,
      this.getAdminTokenOptions(this.getAdminTokenContext(roles)),
    );
    return {
      user: this.mapAdminUser(user, roles),
      tokens,
    };
  }

  /**
   * Làm mới access token bằng refresh token đã lưu trong tài khoản user.
   */
  async refresh(refreshToken: string): Promise<{
    user: AdminSessionUser;
    tokens: TokenPair;
  }> {
    // Token service chịu trách nhiệm verify, rotate và cấp token mới.
    const { user, tokens } = await this.authTokenService.refreshToken(
      refreshToken,
      this.getAdminTokenOptions(),
    );
    const roles = await this.getRoleNames(user._id.toString());
    this.ensureAdminRole(roles);

    return {
      user: this.mapAdminUser(user, roles),
      tokens,
    };
  }

  /**
   * Thu hồi refresh token của phiên hiện tại.
   */
  async logout(refreshToken?: string, accessToken?: string): Promise<void> {
    await this.accessTokenBlacklist.add(accessToken);
    await this.authTokenService.revokeRefreshToken(refreshToken);
  }

  /**
   * Thu hồi toàn bộ refresh token của user đang đăng nhập.
   */
  async logoutAll(userId: string, accessToken?: string): Promise<void> {
    await this.accessTokenBlacklist.add(accessToken);
    await this.authTokenService.revokeAllRefreshTokens(userId);
  }

  /**
   * Lấy thông tin admin hiện tại từ user id trong JWT.
   */
  async getCurrentAdmin(userId: string): Promise<AdminSessionUser> {
    const user = await this.getActiveUser(userId);
    const roles = await this.getRoleNames(user._id.toString());
    this.ensureAdminRole(roles);
    return this.mapAdminUser(user, roles);
  }

  /**
   * Cấu hình cookie thống nhất cho admin auth.
   */
  getCookieOptions(): {
    baseOptions: AdminCookieOptions;
    accessMaxAge: number;
    refreshMaxAge: number;
  } {
    const isProduction =
      this.configService.get<boolean>('app.isProduction') ?? false;

    return {
      baseOptions: {
        httpOnly: true,
        secure: isProduction,
        sameSite: isProduction ? 'none' : 'lax',
        path: '/',
      },
      accessMaxAge: this.durationToMs(
        this.configService.get<string>('auth.jwt.adminAccessExpiresIn') ||
          '15m',
      ),
      refreshMaxAge: this.durationToMs(
        this.configService.get<string>('auth.jwt.adminRefreshExpiresIn') ||
          '7d',
      ),
    };
  }

  private async getActiveUser(userId: string): Promise<UserDocument> {
    const user = await this.userRepository.findById(userId);
    if (!user || user.status === UserStatus.INACTIVE) {
      throw new UnauthorizedException('Tài khoản không còn hoạt động.');
    }
    return user;
  }

  private async getRoleNames(userId: string): Promise<string[]> {
    const { roles } = await this.userRepository.getRolesAndPermissions(userId);
    return roles;
  }

  private ensureAdminRole(roles: string[]) {
    const canAccessAdmin = roles.some((role) =>
      this.allowedAdminRoles.includes(role),
    );
    if (!canAccessAdmin) {
      throw new UnauthorizedException('Tài khoản không có quyền quản trị.');
    }
  }

  private throwLoginError(detailMessage: string): never {
    // Production không trả lỗi quá chi tiết để hạn chế dò tài khoản và trạng thái đăng nhập.
    const isProduction =
      this.configService.get<boolean>('app.isProduction') ?? false;
    const message = isProduction
      ? 'Tên đăng nhập hoặc mật khẩu không chính xác.'
      : detailMessage;

    throw new UnauthorizedException(message);
  }

  private mapAdminUser(user: UserDocument, roles: string[]): AdminSessionUser {
    return {
      id: user._id.toString(),
      username: user.username || user.email || '',
      displayName: user.displayName || user.name,
      roles,
      isActive: user.status !== UserStatus.INACTIVE,
      createdAt: (user as any).createdAt ?? null,
      updatedAt: (user as any).updatedAt ?? null,
    };
  }

  private getAdminTokenContext(roles: string[]): AuthTokenContext {
    return roles.includes('admin') ? 'admin' : 'law';
  }

  private getAdminTokenOptions(
    tokenContext: AuthTokenContext = 'admin',
  ): AuthTokenOptions {
    return {
      accessExpiresIn:
        this.configService.get<string>('auth.jwt.adminAccessExpiresIn') ||
        '15m',
      refreshExpiresIn:
        this.configService.get<string>('auth.jwt.adminRefreshExpiresIn') ||
        '7d',
      tokenContext,
      allowedRefreshTokenContexts: ['admin', 'law'],
    };
  }

  private durationToMs(value: string): number {
    const match = /^(\d+)(ms|s|m|h|d)?$/.exec(value.trim());
    if (!match) return 15 * 60 * 1000;

    const amount = Number(match[1]);
    const unit = match[2] || 'ms';
    const multiplier: Record<string, number> = {
      ms: 1,
      s: 1000,
      m: 60 * 1000,
      h: 60 * 60 * 1000,
      d: 24 * 60 * 60 * 1000,
    };

    return amount * multiplier[unit];
  }
}
