// src/auth/guards/permission.guard.ts
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { Types } from 'mongoose';
import { Request } from 'express';

import { IS_PUBLIC_KEY } from 'src/auth/decorators/is-public.decorator';
import { PERMISSIONS_KEY } from '../decorators/permission.decorator';
import { JwtPayload } from 'src/auth/guards/jwt-auth.guard';
import { UserRoleRepository } from 'src/user-roles/repositories/user-role.repository';
import { PermissionRepository } from '../repositories/permission.repository';
import { RoleRepository } from 'src/roles/repositories/role.repository';

const ADMIN_ROLE = 'admin';

/**
 * Queries the database for the user's live permissions on every request.
 * This ensures role/permission changes take effect immediately without
 * requiring the user to re-login.
 *
 * Execution order (both registered globally via APP_GUARD):
 *   1. JwtAuthGuard   → validates token, attaches request.user & request.jwtPayload
 *   2. PermissionGuard → reads userId from jwtPayload, queries DB, checks permissions
 */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly userRoleRepo: UserRoleRepository,
    private readonly permissionRepo: PermissionRepository,
    private readonly roleRepo: RoleRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // ── 1. Skip public routes ───────────────────────────────────────────────
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    // ── 2. Get required permissions from @Permissions() decorator ───────────
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    // No @Permissions() declared → any authenticated user may proceed
    if (!requiredPermissions || requiredPermissions.length === 0) return true;

    // ── 3. Read JWT payload attached by JwtAuthGuard ────────────────────────
    const request = context.switchToHttp().getRequest<Request>();
    const payload: JwtPayload | undefined = request['jwtPayload'];

    if (!payload) {
      throw new ForbiddenException('Không có thông tin xác thực');
    }

    const userId = new Types.ObjectId(payload.sub);

    // ── 4. Admin bypass via User.roles[] string array (set at register/seed) ─
    //   Avoids an extra Role collection query for the common admin case.
    let roleIds = await this.userRoleRepo.findRoleIdsByUserId(userId);

    if (!roleIds || roleIds.length < 1) {
      const userRole = await this.roleRepo.findByName('user');
      if (!userRole) {
        throw new InternalServerErrorException(
          'Vai trò người dùng chưa được tạo!',
        );
      }
      roleIds = [userRole._id];
    }

    const roles = await this.roleRepo.findByIds(roleIds);

    const isAdmin = roles.some((role) => role.name === ADMIN_ROLE);

    if (isAdmin) return true;

    // ── 5. Query live permissions for those roles ──────────────────────────
    const permissions =
      await this.permissionRepo.findPermissionsByRoleIds(roleIds);

    // Build a Set<'action:resource'> for O(1) lookup
    const permissionSet = new Set(
      permissions.map((p) => `${p.action}:${p.resource}`),
    );

    // ── 6. Verify every required permission is present ──────────────────────
    const missing = requiredPermissions.filter((p) => !permissionSet.has(p));

    if (missing.length > 0) {
      throw new ForbiddenException(
        'Bạn không có quyền thực hiện hành động này. ',
      );
    }

    return true;
  }
}
