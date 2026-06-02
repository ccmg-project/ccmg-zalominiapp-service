// src/auth/guards/jwt-auth.guard.ts
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { UserRepository } from '../../user/repositories/user.repository';
import { IS_PUBLIC_KEY } from '../decorators/is-public.decorator';
import { UserDto } from '../interfaces/auth.interface';
import { AuthProvider, UserStatus } from '../../user/schemas/user.schema';
// ─── JWT payload shape stored in the signed token ───────────────────────────
export interface JwtPayload {
  sub: string;
  provider: AuthProvider;
  iat: number;
  exp: number;
}

// ─── Paths mở public (dùng cho route từ thư viện bên ngoài không gắn @IsPublic() được) ──
const PUBLIC_PATHS = ['/metrics'];

// ─── Guard ───────────────────────────────────────────────────────────────────
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly userRepository: UserRepository,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    // ── 0. Allow whitelisted paths (third-party controllers) ──────────────────
    const request = context.switchToHttp().getRequest<Request>();
    if (PUBLIC_PATHS.includes(request.path)) return true;

    // ── 1. Allow public routes ────────────────────────────────────────────────
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    // ── 2. Extract & verify token ─────────────────────────────────────────────
    const token =
      this.extractTokenFromHeader(request) || this.extractTokenFromCookie(request);
    if (!token) {
      throw new UnauthorizedException('Token không được cung cấp');
    }
    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Token không hợp lệ hoặc đã hết hạn');
    }
    // ── 3. Validate user still exists ─────────────────────────────────────────
    const user = await this.userRepository.findById(payload.sub);
    if (!user || user.status === UserStatus.INACTIVE) {
      throw new UnauthorizedException('Người dùng không còn tồn tại');
    }
    // ── 4. Build UserDto and attach to request ────────────────────────────────
    //   Using the JWT payload for roles/permissions avoids extra DB joins on
    //   every request; re-issue the token when roles change.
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
    request['user'] = userDto; // consumed by @CurrentUser()
    request['jwtPayload'] = payload; // consumed by PermissionGuard
    return true;
  }
  private extractTokenFromHeader(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }

  private extractTokenFromCookie(request: Request): string | undefined {
    // Admin frontend dùng HTTP-only cookie nên guard cần đọc thêm accessToken.
    const cookies = request.headers.cookie?.split(';') ?? [];
    const accessTokenCookie = cookies.find((cookie) =>
      cookie.trim().startsWith('accessToken='),
    );
    if (!accessTokenCookie) return undefined;

    return decodeURIComponent(accessTokenCookie.split('=').slice(1).join('='));
  }
}
