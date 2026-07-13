import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { UserRepository } from 'src/modules/users/public-api';
import { UserDocument } from 'src/modules/users/schemas/user.schema';
import { AuthProvider, UserStatus } from 'src/modules/users/public-api';
import { TokenPair } from '../interfaces/auth.interface';
import {
  AccessJwtPayload,
  RefreshJwtPayload,
  RoleCode,
} from '../interfaces/jwt-payload.interface';

export interface AuthTokenOptions {
  accessExpiresIn: string | number;
  refreshExpiresIn: string;
  allowedRefreshRoles?: RoleCode[];
  sessionId?: string;
}

@Injectable()
export class AuthTokenService {
  private readonly supportedRoleCodes: RoleCode[] = ['user', 'law', 'admin'];

  constructor(
    private readonly userRepository: UserRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async issueTokenPair(
    user: UserDocument,
    options: AuthTokenOptions,
  ): Promise<TokenPair> {
    const sessionId = options.sessionId ?? randomUUID();
    const roles = await this.getUserRoleCodes(user._id.toString());
    const accessToken = this.signAccessToken(user, roles, sessionId, options);
    const refreshToken = this.signRefreshToken(user, sessionId, options);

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
      throw new UnauthorizedException('Refresh token da bi thu hoi');
    }

    const user = await this.getActiveUser(payload.sub);
    const roles = await this.getUserRoleCodes(payload.sub);
    this.ensureAllowedRefreshRoles(roles, options.allowedRefreshRoles);

    await this.userRepository.removeRefreshToken(payload.sub, refreshToken);
    const tokens = await this.issueTokenPair(user, {
      ...options,
      sessionId: payload.sessionId,
    });

    return { user, tokens };
  }

  async revokeRefreshToken(refreshToken?: string): Promise<void> {
    if (!refreshToken) return;

    const payload = this.verifyRefreshToken(refreshToken);
    await this.userRepository.removeRefreshToken(payload.sub, refreshToken);
  }

  async revokeAllRefreshTokens(userId: string): Promise<void> {
    await this.userRepository.clearAllRefreshTokens(userId);
  }

  private signAccessToken(
    user: UserDocument,
    roles: RoleCode[],
    sessionId: string,
    options: AuthTokenOptions,
  ): string {
    const payload: AccessJwtPayload = {
      sub: user._id.toString(),
      provider: user.provider || AuthProvider.EMAIL,
      roles,
      type: 'access',
      sessionId,
    };

    return this.jwtService.sign<AccessJwtPayload>(payload, {
      secret: this.getAccessSecret(),
      expiresIn: options.accessExpiresIn as any,
    });
  }

  private signRefreshToken(
    user: UserDocument,
    sessionId: string,
    options: AuthTokenOptions,
  ): string {
    const payload: RefreshJwtPayload = {
      sub: user._id.toString(),
      type: 'refresh',
      sessionId,
    };

    return this.jwtService.sign<RefreshJwtPayload>(payload, {
      secret: this.getRefreshSecret(),
      expiresIn: options.refreshExpiresIn as any,
    });
  }

  private verifyRefreshToken(refreshToken: string): RefreshJwtPayload {
    try {
      const payload = this.jwtService.verify<RefreshJwtPayload>(refreshToken, {
        secret: this.getRefreshSecret(),
      });

      if (!this.isRefreshPayload(payload)) {
        throw new UnauthorizedException('Refresh token khong hop le');
      }

      return payload;
    } catch {
      throw new UnauthorizedException(
        'Refresh token khong hop le hoac da het han',
      );
    }
  }

  private async getActiveUser(userId: string): Promise<UserDocument> {
    const user = await this.userRepository.findById(userId);
    if (!user || user.status === UserStatus.INACTIVE) {
      throw new UnauthorizedException('Tai khoan khong con hoat dong');
    }

    return user;
  }

  private async getUserRoleCodes(userId: string): Promise<RoleCode[]> {
    const { roles } = await this.userRepository.getRolesAndPermissions(userId);
    return roles.filter((role): role is RoleCode =>
      this.supportedRoleCodes.includes(role as RoleCode),
    );
  }

  private ensureAllowedRefreshRoles(
    roles: RoleCode[],
    allowedRoles?: RoleCode[],
  ): void {
    if (!allowedRoles?.length) return;

    const hasAllowedRole = roles.some((role) => allowedRoles.includes(role));
    if (!hasAllowedRole) {
      throw new UnauthorizedException('Refresh token khong hop le');
    }
  }

  private isRefreshPayload(payload: RefreshJwtPayload): boolean {
    return (
      payload?.type === 'refresh' &&
      typeof payload.sub === 'string' &&
      typeof payload.sessionId === 'string'
    );
  }

  private getAccessSecret(): string {
    return this.configService.get<string>('auth.jwt.accessSecret') || '';
  }

  private getRefreshSecret(): string {
    return this.configService.get<string>('auth.jwt.refreshSecret') || '';
  }

  private getSaltRounds(): number {
    return this.configService.get<number>('auth.bcrypt.saltRounds') ?? 10;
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
