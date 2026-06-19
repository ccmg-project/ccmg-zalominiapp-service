import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { IS_PUBLIC_KEY } from 'src/modules/auth/decorators/is-public.decorator';
import { JwtPayload } from 'src/modules/auth/guards/jwt-auth.guard';
import { PERMISSIONS_KEY } from '../decorators/permission.decorator';
import { AccessControlService } from '../services/access-control.service';

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accessControlService: AccessControlService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredPermissions || requiredPermissions.length === 0) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const payload: JwtPayload | undefined = request['jwtPayload'];
    if (!payload?.sub) {
      throw new ForbiddenException('Không có thông tin xác thực');
    }

    const hasPermission = await this.accessControlService.can(
      payload.sub,
      requiredPermissions,
    );
    if (!hasPermission) {
      throw new ForbiddenException(
        'Bạn không có quyền thực hiện hành động này.',
      );
    }

    return true;
  }
}
