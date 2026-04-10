import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/permission.decorator';
import { Permission } from '../enums/permission.enum';
import { RoleService } from '../../roles/services/role.service';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private readonly roleService: RoleService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest();
    if (!user) {
      return false;
    }

    // User's permissions from their assigned roles fetched from DB
    const rolesPermissions = await this.roleService.getPermissionsForRoles(user.roles || []);

    // Directly assigned permissions
    const directPermissions = user.permissions || [];

    // Combine all unique permissions
    const allUserPermissions = new Set([...rolesPermissions, ...directPermissions]);

    // Check if user has all required permissions
    const hasPermission = requiredPermissions.every((permission) =>
      allUserPermissions.has(permission),
    );

    if (!hasPermission) {
      throw new ForbiddenException('Bạn không có quyền thực hiện hành động này');
    }

    return true;
  }
}
