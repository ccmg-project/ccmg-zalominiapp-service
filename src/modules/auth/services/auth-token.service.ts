import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { TokenPair } from '../interfaces/auth.interface';
import { UserRepository } from 'src/modules/user/repositories/user.repository';
import {
  AuthProvider,
  UserDocument,
  UserStatus,
} from 'src/modules/user/schemas/user.schema';

export type AuthTokenContext = 'user' | 'law' | 'admin';

export interface AuthTokenOptions {
  accessExpiresIn: string | number;
  refreshExpiresIn: string;
  tokenContext: AuthTokenContext;
  allowedRefreshTokenContexts?: AuthTokenContext[];
}

@Injectable()
export class AuthTokenService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Cấp cặp access token và refresh token, sau đó lưu refresh token đã hash.
   */
  async issueTokenPair(
    user: UserDocument,
    options: AuthTokenOptions,
  ): Promise<TokenPair> {
    const accessToken = this.signAccessToken(user, options);
    const refreshToken = this.signRefreshToken(user, options);

    // Refresh token chỉ lưu dạng hash để giảm rủi ro khi dữ liệu bị lộ.
    const hashedRefreshToken = await bcrypt.hash(
      refreshToken,
      this.getSaltRounds(),
    );
    await this.userRepository.addRefreshToken(
      user._id.toString(),
      hashedRefreshToken,
    );

    return {
      accessToken,
      refreshToken,
      expiresIn: this.durationToSeconds(options.accessExpiresIn),
    };
  }

  /**
   * Xác thực refresh token, rotate token cũ và cấp token mới.
   */
  async refreshToken(
    refreshToken: string,
    options: AuthTokenOptions,
  ): Promise<{ user: UserDocument; tokens: TokenPair }> {
    const payload = this.verifyRefreshToken(refreshToken);

    const isValid = await this.userRepository.hasRefreshToken(
      payload.sub,
      refreshToken,
    );
    if (!isValid) {
      throw new UnauthorizedException('Refresh token đã bị thu hồi');
    }

    const user = await this.getActiveUser(payload.sub);

    // Refresh token được rotate để giảm thời gian sống của token cũ.
    await this.userRepository.removeRefreshToken(payload.sub, refreshToken);
    const tokens = await this.issueTokenPair(user, {
      ...options,
      tokenContext: this.resolveRefreshTokenContext(payload.context, options),
    });

    return { user, tokens };
  }

  /**
   * Thu hồi refresh token của một phiên đăng nhập.
   */
  async revokeRefreshToken(refreshToken?: string): Promise<void> {
    if (!refreshToken) return;

    const payload = this.verifyRefreshToken(refreshToken);
    await this.userRepository.removeRefreshToken(payload.sub, refreshToken);
  }

  /**
   * Thu hồi toàn bộ refresh token của một user.
   */
  async revokeAllRefreshTokens(userId: string): Promise<void> {
    await this.userRepository.clearAllRefreshTokens(userId);
  }

  private signAccessToken(
    user: UserDocument,
    options: AuthTokenOptions,
  ): string {
    const payload = {
      sub: user._id.toString(),
      provider: user.provider || AuthProvider.EMAIL,
      context: options.tokenContext,
      type: 'access',
    };

    return this.jwtService.sign(payload, {
      expiresIn: options.accessExpiresIn as any,
    });
  }

  private signRefreshToken(
    user: UserDocument,
    options: AuthTokenOptions,
  ): string {
    return this.jwtService.sign(
      {
        sub: user._id.toString(),
        context: options.tokenContext,
        type: 'refresh',
      },
      {
        secret: this.getRefreshSecret(),
        expiresIn: options.refreshExpiresIn as any,
      },
    );
  }

  private verifyRefreshToken(refreshToken: string): {
    sub: string;
    context?: AuthTokenContext;
    type?: string;
  } {
    try {
      const payload = this.jwtService.verify<{
        sub: string;
        context?: AuthTokenContext;
        type?: string;
      }>(refreshToken, { secret: this.getRefreshSecret() });

      // Token cũ chưa có type vẫn được chấp nhận để không ép user đăng nhập lại.
      if (payload.type && payload.type !== 'refresh') {
        throw new UnauthorizedException('Refresh token không hợp lệ');
      }

      return payload;
    } catch {
      throw new UnauthorizedException(
        'Refresh token không hợp lệ hoặc đã hết hạn',
      );
    }
  }

  private async getActiveUser(userId: string): Promise<UserDocument> {
    const user = await this.userRepository.findById(userId);
    if (!user || user.status === UserStatus.INACTIVE) {
      throw new UnauthorizedException('Tài khoản không còn hoạt động');
    }

    return user;
  }

  private getRefreshSecret(): string {
    return this.configService.get<string>('auth.jwt.refreshSecret') || '';
  }

  private getSaltRounds(): number {
    return this.configService.get<number>('auth.bcrypt.saltRounds') ?? 10;
  }

  private resolveRefreshTokenContext(
    tokenContext: AuthTokenContext | undefined,
    options: AuthTokenOptions,
  ): AuthTokenContext {
    if (!tokenContext) return options.tokenContext;
    if (tokenContext === options.tokenContext) return tokenContext;

    if (options.allowedRefreshTokenContexts?.includes(tokenContext)) {
      return tokenContext;
    }

    throw new UnauthorizedException('Refresh token không hợp lệ');
  }

  private durationToSeconds(value: string | number): number {
    if (typeof value === 'number') return value;

    const match = /^(\d+)(ms|s|m|h|d)?$/.exec(value.trim());
    if (!match) return 3600;

    const amount = Number(match[1]);
    const unit = match[2] || 's';
    const multiplier: Record<string, number> = {
      ms: 1 / 1000,
      s: 1,
      m: 60,
      h: 60 * 60,
      d: 24 * 60 * 60,
    };

    return Math.floor(amount * multiplier[unit]);
  }
}
