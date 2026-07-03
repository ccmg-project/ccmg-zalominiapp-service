// src/auth/services/social-auth.service.ts
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';
import appleSignin from 'apple-signin-auth';
import { firstValueFrom } from 'rxjs';

import { UserRepository } from '../../users/repositories/user.repository';
import {
  SocialLoginRequestDto,
  SocialProvider,
} from '../dto/request/social-login.request.dto';
import { AuthProvider } from '../../users/schemas/user.schema';
import { mapToUserDto } from '../../users/mappers/user.mapper';
import { AuthResponse } from '../interfaces/auth.interface';
import { AuthTokenService } from './auth-token.service';
import { AuthRoleService } from './auth-role.service';
import { getUserTokenOptions } from '../constants/auth-token.constants';
import { RankingEventType } from 'src/modules/ranking/interfaces/ranking.interface';
import { LearningStreakService } from 'src/modules/ranking/services/learning-streak.service';
import { RankingService } from 'src/modules/ranking/services/ranking.service';

interface SocialProfile {
  providerId: string;
  email?: string;
  name: string;
  avatar?: string;
}

@Injectable()
export class SocialAuthService {
  private readonly logger = new Logger(SocialAuthService.name);
  private readonly googleClient: OAuth2Client;

  constructor(
    private readonly userRepository: UserRepository,
    private readonly authTokenService: AuthTokenService,
    private readonly authRoleService: AuthRoleService,
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
    private readonly rankingService: RankingService,
    private readonly learningStreakService: LearningStreakService,
  ) {
    this.googleClient = new OAuth2Client(
      this.configService.get<string>('auth.social.googleClientId'),
    );
  }

  async socialLogin(dto: SocialLoginRequestDto): Promise<AuthResponse> {
    let profile: SocialProfile;

    if (dto.provider === SocialProvider.GOOGLE) {
      profile = await this.verifyGoogle(dto.token);
    } else if (dto.provider === SocialProvider.FACEBOOK) {
      profile = await this.verifyFacebook(dto.token);
    } else {
      profile = await this.verifyApple(dto.token, dto.name);
    }

    return this.findOrCreateUser(dto.provider, profile);
  }

  // Trong verifyApple(), ưu tiên name từ Flutter nếu có:
  private async verifyApple(
    identityToken: string,
    nameFromClient?: string,
  ): Promise<SocialProfile> {
    const payload = await appleSignin.verifyIdToken(identityToken, {
      audience: this.configService.get<string>('auth.social.appleClientId'),
      ignoreExpiration: false,
    });

    return {
      providerId: payload.sub,
      email: payload.email,
      name: nameFromClient ?? payload.email?.split('@')[0] ?? 'Apple User',
    };
  }

  // ── Google ──────────────────────────────────────────────────────────────

  private async verifyGoogle(idToken: string): Promise<SocialProfile> {
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken,
        audience: this.configService.get<string>('auth.social.googleClientId'),
      });
      const payload = ticket.getPayload();
      if (!payload?.sub) throw new Error('Empty payload');

      return {
        providerId: payload.sub,
        email: payload.email,
        name: payload.name ?? payload.email ?? 'User',
        avatar: payload.picture,
      };
    } catch {
      throw new UnauthorizedException('Google token không hợp lệ');
    }
  }

  // ── Facebook ─────────────────────────────────────────────────────────────

  private async verifyFacebook(accessToken: string): Promise<SocialProfile> {
    try {
      const appToken = `${this.configService.get('auth.social.facebookAppId')}|${this.configService.get('auth.social.facebookAppSecret')}`;

      // 1. Verify token is genuine
      const debugUrl = `https://graph.facebook.com/debug_token?input_token=${accessToken}&access_token=${appToken}`;
      const { data: debug } = await firstValueFrom(
        this.httpService.get<{ data: { is_valid: boolean; user_id: string } }>(
          debugUrl,
        ),
      );
      if (!debug.data.is_valid) throw new Error('Invalid token');

      // 2. Fetch profile
      const profileUrl = `https://graph.facebook.com/me?fields=id,name,email,picture.type(large)&access_token=${accessToken}`;
      const { data: fbUser } = await firstValueFrom(
        this.httpService.get<{
          id: string;
          name: string;
          email?: string;
          picture?: { data: { url: string } };
        }>(profileUrl),
      );

      return {
        providerId: fbUser.id,
        email: fbUser.email,
        name: fbUser.name,
        avatar: fbUser.picture?.data?.url,
      };
    } catch {
      throw new UnauthorizedException('Facebook token không hợp lệ');
    }
  }

  // ── Find or Create ───────────────────────────────────────────────────────

  private async findOrCreateUser(
    provider: SocialProvider,
    profile: SocialProfile,
  ): Promise<AuthResponse> {
    const providerIdField = {
      [SocialProvider.GOOGLE]: 'googleId',
      [SocialProvider.FACEBOOK]: 'facebookId',
      [SocialProvider.APPLE]: 'appleId',
    }[provider];

    const authProvider = {
      [SocialProvider.GOOGLE]: AuthProvider.GOOGLE,
      [SocialProvider.FACEBOOK]: AuthProvider.FACEBOOK,
      [SocialProvider.APPLE]: AuthProvider.APPLE,
    }[provider];

    // 1. Find by provider-specific ID
    let user = await this.userRepository.findOneBy({
      [providerIdField]: profile.providerId,
    });

    // 2. If email exists, link to existing account
    if (!user && profile.email) {
      user = await this.userRepository.findByEmail(profile.email);
      if (user) {
        // Link this social provider to the existing account
        await this.userRepository.updateById(user._id.toString(), {
          [providerIdField]: profile.providerId,
          avatar: user.avatar ?? profile.avatar,
        });
        user = await this.userRepository.findById(user._id.toString());
      }
    }

    // 3. Create new user
    if (!user) {
      user = await this.userRepository.createSocialUser({
        [providerIdField]: profile.providerId,
        email: profile.email,
        name: profile.name,
        avatar: profile.avatar,
        provider: authProvider,
      });
    }

    await this.authRoleService.ensureDefaultUserRole(user._id);

    // Social login dùng chung cơ chế token với email và Zalo login.
    const tokens = await this.authTokenService.issueTokenPair(
      user,
      getUserTokenOptions(this.configService),
    );
    await this.awardDailyLogin(user._id.toString());
    await this.recordLearningStreak(user._id.toString());
    return { user: mapToUserDto(user), tokens };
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
