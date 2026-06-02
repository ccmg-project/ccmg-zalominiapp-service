// src/auth/services/social-auth.service.ts
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';
import appleSignin from 'apple-signin-auth';
import { firstValueFrom } from 'rxjs';

import { UserRepository } from '../../user/repositories/user.repository';
import {
  SocialLoginRequestDto,
  SocialProvider,
} from '../dto/request/social-login.request.dto';
import { AuthProvider } from '../../user/schemas/user.schema';
import { mapToUserDto } from '../../user/mappers/user.mapper';
import { AuthResponse } from '../interfaces/auth.interface';
import { RoleRepository } from 'src/modules/roles/repositories/role.repository';
import { UserRoleRepository } from 'src/modules/user-roles/repositories/user-role.repository';
import { AuthTokenOptions, AuthTokenService } from './auth-token.service';

interface SocialProfile {
  providerId: string;
  email?: string;
  name: string;
  avatar?: string;
}

@Injectable()
export class SocialAuthService {
  private readonly googleClient: OAuth2Client;
  private readonly userTokenOptions: AuthTokenOptions = {
    accessExpiresIn: 3600,
    refreshExpiresIn: '30d',
    tokenContext: 'user',
  };

  constructor(
    private readonly userRepository: UserRepository,
    private readonly userRoleRepository: UserRoleRepository,
    private readonly roleRepository: RoleRepository,
    private readonly authTokenService: AuthTokenService,
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {
    this.googleClient = new OAuth2Client(
      this.configService.get<string>('GOOGLE_CLIENT_ID'),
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
      audience: this.configService.get<string>('APPLE_CLIENT_ID'),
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
        audience: this.configService.get<string>('GOOGLE_CLIENT_ID'),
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
      const appToken = `${this.configService.get('FACEBOOK_APP_ID')}|${this.configService.get('FACEBOOK_APP_SECRET')}`;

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

    const defaultRole = await this.roleRepository.findByName('user');
    if (defaultRole) {
      const existedUserRole =
        await this.userRoleRepository.existsByUserIdAndRoleId(
          user._id,
          defaultRole._id,
        );

      if (!existedUserRole) {
        await this.userRoleRepository.create({
          userId: user._id,
          roleId: defaultRole._id,
        });
      }
    }

    // Social login dùng chung cơ chế token với email và Zalo login.
    const tokens = await this.authTokenService.issueTokenPair(
      user,
      this.userTokenOptions,
    );
    return { user: mapToUserDto(user), tokens };
  }
}
