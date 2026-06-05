import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { AccessTokenBlacklistService } from 'src/common/security/access-token-blacklist.service';
import { extractAccessTokenFromRequest } from 'src/common/security/auth-token-extractor.util';
import { SecurityLoggerService } from 'src/common/security/security-logger.service';
import { UserRepository } from '../../user/repositories/user.repository';
import { AuthProvider, UserStatus } from '../../user/schemas/user.schema';
import { IS_PUBLIC_KEY } from '../decorators/is-public.decorator';
import { UserDto } from '../interfaces/auth.interface';
import type { AuthTokenContext } from '../services/auth-token.service';

export interface JwtPayload {
  sub: string;
  provider: AuthProvider;
  context?: AuthTokenContext;
  type?: 'access' | 'refresh';
  iat: number;
  exp: number;
}

const PUBLIC_PATHS = ['/metrics'];

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly userRepository: UserRepository,
    private readonly accessTokenBlacklist: AccessTokenBlacklistService,
    private readonly securityLogger: SecurityLoggerService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();

    // Cho phép các route public và route hạ tầng không cần JWT.
    if (PUBLIC_PATHS.includes(request.path) || this.isPublicRoute(context)) {
      return true;
    }

    // Access token có thể đến từ Bearer header hoặc HTTP-only cookie của admin.
    const token = extractAccessTokenFromRequest(request);
    if (!token) {
      throw new UnauthorizedException('Token không được cung cấp');
    }

    // Token đã bị thu hồi sau logout không được tiếp tục truy cập API.
    if (await this.accessTokenBlacklist.has(token)) {
      this.securityLogger.logInvalidToken(request);
      throw new UnauthorizedException('Phiên đăng nhập đã kết thúc');
    }

    const payload = await this.verifyAccessToken(token, request);
    const user = await this.userRepository.findById(payload.sub);

    // Luôn kiểm tra trạng thái user hiện tại để token cũ không bypass được tài khoản đã khóa.
    if (!user || user.status === UserStatus.INACTIVE) {
      throw new UnauthorizedException('Người dùng không còn tồn tại');
    }

    const userDto: UserDto = {
      id: payload.sub,
      email: user.email,
      username: user.username,
      name: user.name,
      displayName: user.displayName,
      phoneNumber: user.phoneNumber,
      gender: user.gender,
      bod: user.bod,
      avatar: user.avatar,
      provider: payload.provider,
      status: user.status,
      zaloId: user.zaloId,
    };

    // Gắn dữ liệu đã chuẩn hóa để decorator và permission guard dùng chung.
    request['user'] = userDto;
    request['jwtPayload'] = payload;

    return true;
  }

  private isPublicRoute(context: ExecutionContext): boolean {
    return this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
  }

  private async verifyAccessToken(
    token: string,
    request: Request,
  ): Promise<JwtPayload> {
    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: this.configService.get<string>('auth.jwt.accessSecret'),
      });

      // Refresh token chỉ dùng cho endpoint refresh, không được dùng thay access token.
      if (payload.type && payload.type !== 'access') {
        throw new UnauthorizedException('Token không hợp lệ');
      }

      return payload;
    } catch {
      this.securityLogger.logInvalidToken(request);
      throw new UnauthorizedException('Token không hợp lệ hoặc đã hết hạn');
    }
  }
}
