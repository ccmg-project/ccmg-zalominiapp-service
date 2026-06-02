// src/auth/auth.service.ts
import {
  Injectable,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';
import { UserRepository } from 'src/modules/user/repositories/user.repository';
import { ZaloService } from './zalo.service';
import { RegisterRequestDto } from '../dto/request/register.request.dto';
import { AuthResponse, TokenPair } from '../interfaces/auth.interface';
import { LoginRequestDto } from '../dto/request/login.request.dto';
import { ZaloLoginRequestDto } from '../dto/request/zalo-login.request.dto';
import { RefreshTokenRequestDto } from '../dto/request/refresh-token.request.dto';
import * as bcrypt from 'bcrypt';
import { mapToUserDto } from 'src/modules/user/mappers/user.mapper';
import { RoleRepository } from 'src/modules/roles/repositories/role.repository';
import { UserRoleRepository } from 'src/modules/user-roles/repositories/user-role.repository';
import { AuthTokenOptions, AuthTokenService } from './auth-token.service';

@Injectable()
export class AuthService {
  private readonly saltRounds = 10;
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
    private readonly zaloService: ZaloService,
  ) { }

  // ── Email/Password Auth ─────────────────────────────────────────────────

  async register(dto: RegisterRequestDto): Promise<AuthResponse> {
    const existing = await this.userRepository.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException('EMAIL_IN_USE');
    }

    // Mật khẩu chỉ lưu dạng hash để bảo vệ thông tin đăng nhập.
    const passwordHash = await bcrypt.hash(dto.password, this.saltRounds);

    const user = await this.userRepository.createEmailUser({
      email: dto.email,
      password: passwordHash,
      name: dto.name,
      phoneNumber: dto.phoneNumber,
      gender: dto.gender,
      bod: dto.bod ? new Date(dto.bod) : undefined,
    });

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

    const tokens = await this.authTokenService.issueTokenPair(
      user,
      this.userTokenOptions,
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
      this.userTokenOptions,
    );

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

    const tokens = await this.authTokenService.issueTokenPair(
      user,
      this.userTokenOptions,
    );
    return { user: mapToUserDto(user), tokens };
  }

  // ── Token Operations ────────────────────────────────────────────────────

  async refreshToken(dto: RefreshTokenRequestDto): Promise<TokenPair> {
    // Refresh token được xử lý tập trung để user auth và admin auth dùng chung.
    const { tokens } = await this.authTokenService.refreshToken(
      dto.refreshToken,
      this.userTokenOptions,
    );
    return tokens;
  }

  async logout(userId: string, refreshToken: string): Promise<void> {
    // userId được guard xác thực trước; refresh token xác định phiên cần thu hồi.
    void userId;
    await this.authTokenService.revokeRefreshToken(refreshToken);
  }
}
