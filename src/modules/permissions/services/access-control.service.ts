import { ForbiddenException, Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { PermissionRepository } from '../repositories/permission.repository';
import { RolePermissionRepository } from '../repositories/role-permission.repository';
import { RoleRepository } from 'src/modules/roles/repositories/role.repository';
import { UserRoleRepository } from 'src/modules/user-roles/repositories/user-role.repository';
import { AccessCacheService } from './access-cache.service';

export interface EffectivePermissions {
  roles: string[];
  permissions: string[];
  isAdmin: boolean;
}

@Injectable()
export class AccessControlService {
  constructor(
    private readonly roleRepository: RoleRepository,
    private readonly userRoleRepository: UserRoleRepository,
    private readonly permissionRepository: PermissionRepository,
    private readonly rolePermissionRepository: RolePermissionRepository,
    private readonly accessCache: AccessCacheService,
  ) {}

  async getEffectivePermissions(userId: string): Promise<EffectivePermissions> {
    const cached = await this.accessCache.get<EffectivePermissions>(userId);
    if (cached) return cached;

    if (!Types.ObjectId.isValid(userId)) {
      throw new ForbiddenException('Thông tin người dùng không hợp lệ');
    }

    const roleIds = await this.userRoleRepository.findRoleIdsByUserId(
      new Types.ObjectId(userId),
    );
    if (!roleIds.length) {
      throw new ForbiddenException('Người dùng chưa được gán vai trò');
    }

    const roles = await this.roleRepository.findByIds(roleIds);
    const activeRoleIds = roles.map((role) => role._id as Types.ObjectId);
    const roleNames = roles.map((role) => role.name);

    if (!activeRoleIds.length) {
      throw new ForbiddenException('Người dùng chưa có vai trò hoạt động');
    }

    const permissionIds =
      await this.rolePermissionRepository.findPermissionIdsByRoleIds(
        activeRoleIds,
      );
    const permissions = permissionIds.length
      ? await this.permissionRepository.findActiveByIds(permissionIds)
      : await this.permissionRepository.findPermissionsByRoleIds(activeRoleIds);

    const permissionKeys = permissions
      .map((permission) => {
        if ('key' in permission && permission.key) return permission.key;
        return `${permission.action}:${permission.resource}`;
      })
      .filter(Boolean);

    const result: EffectivePermissions = {
      roles: [...new Set(roleNames)],
      permissions: [...new Set(permissionKeys)],
      isAdmin: roleNames.includes('admin'),
    };

    await this.accessCache.set(userId, result);
    return result;
  }

  async can(userId: string, requiredPermissions: string[]): Promise<boolean> {
    const effective = await this.getEffectivePermissions(userId);
    const permissionSet = new Set(effective.permissions);
    return requiredPermissions.every((permission) =>
      permissionSet.has(permission),
    );
  }
}
