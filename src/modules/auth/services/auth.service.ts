// src/auth/auth.service.ts
import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserRepository } from 'src/modules/users/repositories/user.repository';
import { ZaloService } from './zalo.service';
import { RegisterRequestDto } from '../dto/request/register.request.dto';
import { AuthResponse, TokenPair } from '../interfaces/auth.interface';
import { LoginRequestDto } from '../dto/request/login.request.dto';
import { ZaloLoginRequestDto } from '../dto/request/zalo-login.request.dto';
import { RefreshTokenRequestDto } from '../dto/request/refresh-token.request.dto';
import * as bcrypt from 'bcrypt';
import { mapToUserDto } from 'src/modules/users/mappers/user.mapper';
import { AccessTokenBlacklistService } from 'src/common/security/access-token-blacklist.service';
import { AuthTokenService } from './auth-token.service';
import { AuthRoleService } from './auth-role.service';
import { getUserTokenOptions } from '../constants/auth-token.constants';
import { RankingEventType } from 'src/modules/ranking/interfaces/ranking.interface';
import { LearningStreakService } from 'src/modules/ranking/services/learning-streak.service';
import { RankingService } from 'src/modules/ranking/services/ranking.service';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly userRepository: UserRepository,
    private readonly authTokenService: AuthTokenService,
    private readonly authRoleService: AuthRoleService,
    private readonly accessTokenBlacklist: AccessTokenBlacklistService,
    private readonly zaloService: ZaloService,
    private readonly configService: ConfigService,
    private readonly rankingService: RankingService,
    private readonly learningStreakService: LearningStreakService,
  ) {}

  // ── Email/Password Auth ─────────────────────────────────────────────────

  async register(dto: RegisterRequestDto): Promise<AuthResponse> {
    const existing = await this.userRepository.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException('EMAIL_IN_USE');
    }

    // Mật khẩu chỉ lưu dạng hash để bảo vệ thông tin đăng nhập.
    const passwordHash = await bcrypt.hash(dto.password, this.getSaltRounds());

    const user = await this.userRepository.createEmailUser({
      email: dto.email,
      password: passwordHash,
      name: dto.name,
      phoneNumber: dto.phoneNumber,
      gender: dto.gender,
      bod: dto.bod ? new Date(dto.bod) : undefined,
    });

    await this.authRoleService.ensureDefaultUserRole(user._id);

    const tokens = await this.authTokenService.issueTokenPair(
      user,
      this.getUserTokenOptions(),
    );
    return { user: mapToUserDto(user), tokens };
  }

  async login(dto: LoginRequestDto): Promise<AuthResponse> {
    const user = await this.userRepository.findByEmail(dto.email);
    if (!user || !user.password) {
      throw new UnauthorizedException('WRONG_PASSWORD');
    }

    const isMatch = await bcrypt.compare(dto.password, user.password);
    if (!isMatch) {
      throw new UnauthorizedException('WRONG_PASSWORD');
    }

    const tokens = await this.authTokenService.issueTokenPair(
      user,
      this.getUserTokenOptions(),
    );

    await this.awardDailyLogin(user._id.toString());
    await this.recordLearningStreak(user._id.toString());

    return {
      user: mapToUserDto(user),
      tokens,
    };
  }

  // ── Zalo Auth ───────────────────────────────────────────────────────────

  async zaloLogin(dto: ZaloLoginRequestDto): Promise<AuthResponse> {
    let zaloInfo = dto.userInfo;

    if (!zaloInfo?.zaloId) {
      const fetched = await this.zaloService.getUserInfoFromToken(
        dto.accessToken,
      );
      if (!fetched) {
        throw new UnauthorizedException('Không thể xác thực tài khoản Zalo');
      }
      zaloInfo = fetched;
    }

    let phoneNumber: string | undefined;
    if (dto.phoneToken) {
      phoneNumber =
        (await this.zaloService.getPhoneNumber(
          dto.accessToken,
          dto.phoneToken,
        )) ?? undefined;
    }

    const user = await this.userRepository.createOrUpdateZaloUser(
      zaloInfo.zaloId,
      {
        name: zaloInfo.name,
        avatar: zaloInfo.avatar,
        ...(phoneNumber && { phoneNumber }),
      },
    );

    await this.authRoleService.ensureDefaultUserRole(user._id);

    const tokens = await this.authTokenService.issueTokenPair(
      user,
      this.getUserTokenOptions(),
    );
    await this.awardDailyLogin(user._id.toString());
    await this.recordLearningStreak(user._id.toString());
    return { user: mapToUserDto(user), tokens };
  }

  // ── Token Operations ────────────────────────────────────────────────────

  async refreshToken(dto: RefreshTokenRequestDto): Promise<TokenPair> {
    // Refresh token được xử lý tập trung để user auth và admin auth dùng chung.
    const { tokens } = await this.authTokenService.refreshToken(
      dto.refreshToken,
      this.getUserTokenOptions(),
    );
    return tokens;
  }

  async logout(
    userId: string,
    refreshToken: string,
    accessToken?: string,
  ): Promise<void> {
    // userId được guard xác thực trước; refresh token xác định phiên cần thu hồi.
    void userId;
    await this.accessTokenBlacklist.add(accessToken);
    await this.authTokenService.revokeRefreshToken(refreshToken);
  }

  private getSaltRounds(): number {
    // Số vòng hash lấy từ cấu hình chung để đồng bộ với admin backend cũ.
    return this.configService.get<number>('auth.bcrypt.saltRounds') ?? 10;
  }

  private getUserTokenOptions() {
    return getUserTokenOptions(this.configService);
  }

  private async awardDailyLogin(userId: string): Promise<void> {
    const dayKey = this.getLocalDateKey(new Date());
    try {
      await this.rankingService.awardPoints({
        userId,
        eventType: RankingEventType.DAILY_LOGIN,
        sourceId: dayKey,
        idempotencyKey: `daily_login:${userId}:${dayKey}`,
      });
    } catch {
      // Ranking must not block authentication.
    }
  }

  private async recordLearningStreak(userId: string): Promise<void> {
    try {
      await this.learningStreakService.recordDailyLogin(userId);
    } catch (error) {
      this.logger.warn(
        `Failed to record learning streak for user ${userId}: ${this.formatErrorMessage(error)}`,
      );
    }
  }

  private formatErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  private getLocalDateKey(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
