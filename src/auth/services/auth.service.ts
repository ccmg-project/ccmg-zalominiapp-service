// src/auth/auth.service.ts
import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UserRepository } from 'src/user/repositories/user.repository';
import { ZaloService } from './zalo.service';
import { RegisterRequestDto } from '../dto/request/register.request.dto';
import { AuthResponse, TokenPair, UserDto } from '../interfaces/auth.interface';
import { LoginRequestDto } from '../dto/request/login.request.dto';
import { ZaloLoginRequestDto } from '../dto/request/zalo-login.request.dto';
import { RefreshTokenRequestDto } from '../dto/request/refresh-token.request.dto';
import { UserDocument } from 'src/user/schemas/user.schema';
import * as bcrypt from 'bcrypt';
import { mapToUserDto } from 'src/user/mappers/user.mapper';
import { RoleRepository } from 'src/roles/repositories/role.repository';
import { UserRoleRepository } from 'src/user-roles/repositories/user-role.repository';

@Injectable()
export class AuthService {
  private readonly SALT_ROUNDS = 10;
  private readonly ACCESS_TOKEN_EXPIRES = 3600; // 1 hour (seconds)
  private readonly REFRESH_TOKEN_EXPIRES = '30d';

  constructor(
    private readonly userRepository: UserRepository,
    private readonly userRoleRepository: UserRoleRepository,
    private readonly roleRepository: RoleRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly zaloService: ZaloService,
  ) {}

  // ── Email/Password Auth ─────────────────────────────────────────────────

  async register(dto: RegisterRequestDto): Promise<AuthResponse> {
    const existing = await this.userRepository.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException('EMAIL_IN_USE');
    }

    const passwordHash = await bcrypt.hash(dto.password, this.SALT_ROUNDS);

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

    const tokens = await this.generateAndStoreTokens(user);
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

    const tokens = await this.generateAndStoreTokens(user);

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

    const tokens = await this.generateAndStoreTokens(user);
    return { user: mapToUserDto(user), tokens };
  }

  // ── Token Operations ────────────────────────────────────────────────────

  async refreshToken(dto: RefreshTokenRequestDto): Promise<TokenPair> {
    let payload: { sub: string };
    try {
      payload = this.jwtService.verify(dto.refreshToken, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException(
        'Refresh token không hợp lệ hoặc đã hết hạn',
      );
    }

    const hashedToken = await bcrypt.hash(dto.refreshToken, this.SALT_ROUNDS);
    const isValid = await this.userRepository.hasRefreshToken(
      payload.sub,
      hashedToken,
    );
    if (!isValid) {
      throw new UnauthorizedException('Refresh token đã bị thu hồi');
    }

    const user = await this.userRepository.findById(payload.sub);
    if (!user) {
      throw new UnauthorizedException('Người dùng không tồn tại');
    }

    // Rotate: remove old token, issue new pair
    await this.userRepository.removeRefreshToken(payload.sub, hashedToken);
    return this.generateAndStoreTokens(user);
  }

  async logout(userId: string, refreshToken: string): Promise<void> {
    const hashedToken = await bcrypt.hash(refreshToken, this.SALT_ROUNDS);
    await this.userRepository.removeRefreshToken(userId, hashedToken);
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  async generateAndStoreTokens(user: UserDocument): Promise<TokenPair> {
    const payload = {
      sub: user._id.toString(),
      provider: user.provider,
    };

    const accessToken = this.jwtService.sign(payload, {
      expiresIn: this.ACCESS_TOKEN_EXPIRES,
    });

    const refreshToken = this.jwtService.sign(
      { sub: payload.sub },
      {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
        expiresIn: this.REFRESH_TOKEN_EXPIRES,
      },
    );

    const hashedRefreshToken = await bcrypt.hash(
      refreshToken,
      this.SALT_ROUNDS,
    );
    await this.userRepository.addRefreshToken(
      user._id.toString(),
      hashedRefreshToken,
    );

    return {
      accessToken,
      refreshToken,
      expiresIn: this.ACCESS_TOKEN_EXPIRES,
    };
  }
}
