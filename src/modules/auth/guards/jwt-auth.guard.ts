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
import { UserRepository } from '../../users/repositories/user.repository';
import { AuthProvider, UserStatus } from '../../users/schemas/user.schema';
import { IS_PUBLIC_KEY } from '../decorators/is-public.decorator';
import { UserDto } from '../interfaces/auth.interface';
import {
  AccessJwtPayload,
  JwtPayload,
} from '../interfaces/jwt-payload.interface';

export type { AccessJwtPayload, JwtPayload };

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

    if (PUBLIC_PATHS.includes(request.path) || this.isPublicRoute(context)) {
      return true;
    }

    const token = extractAccessTokenFromRequest(request);
    if (!token) {
      throw new UnauthorizedException('Token khong duoc cung cap');
    }

    if (await this.accessTokenBlacklist.has(token)) {
      this.securityLogger.logInvalidToken(request);
      throw new UnauthorizedException('Phien dang nhap da ket thuc');
    }

    const payload = await this.verifyAccessToken(token, request);
    const user = await this.userRepository.findById(payload.sub);
    if (!user || user.status === UserStatus.INACTIVE) {
      throw new UnauthorizedException('Nguoi dung khong con ton tai');
    }

    const userDto: UserDto = {
      id: payload.sub,
      sub: payload.sub,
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
      roles: payload.roles,
    };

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
  ): Promise<AccessJwtPayload> {
    try {
      const payload = await this.jwtService.verifyAsync<AccessJwtPayload>(
        token,
        {
          secret: this.configService.get<string>('auth.jwt.accessSecret'),
        },
      );

      if (!this.isAccessPayload(payload)) {
        throw new UnauthorizedException('Token khong hop le');
      }

      return payload;
    } catch {
      this.securityLogger.logInvalidToken(request);
      throw new UnauthorizedException('Token khong hop le hoac da het han');
    }
  }

  private isAccessPayload(payload: AccessJwtPayload): boolean {
    return (
      payload?.type === 'access' &&
      typeof payload.sub === 'string' &&
      typeof payload.sessionId === 'string' &&
      Object.values(AuthProvider).includes(payload.provider) &&
      Array.isArray(payload.roles)
    );
  }
}
