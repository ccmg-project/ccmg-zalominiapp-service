import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from 'src/modules/users/schemas/user.schema';
import { RoleRepository } from 'src/modules/roles/repositories/role.repository';
import { UserRoleRepository } from 'src/modules/user-roles/repositories/user-role.repository';
import {
  isForbiddenForUserRole,
  RESTRICTED_USER_ROLE_NAME,
} from '../constants/access-policy.constant';
import {
  isKnownPermissionKey,
  PERMISSION_REGISTRY,
} from '../constants/permission-registry.constant';
import { CreateRoleRequestDto } from '../dto/create-role.request.dto';
import { ReplaceRolePermissionsRequestDto } from '../dto/replace-role-permissions.request.dto';
import { ReplaceUserRolesRequestDto } from '../dto/replace-user-roles.request.dto';
import { UpdateRoleRequestDto } from '../dto/update-role.request.dto';
import { PermissionRepository } from '../repositories/permission.repository';
import { RolePermissionRepository } from '../repositories/role-permission.repository';
import { AccessCacheService } from './access-cache.service';
import { AccessControlService, EffectivePermissions } from './access-control.service';

@Injectable()
export class AdminAccessService {
  constructor(
    private readonly roleRepository: RoleRepository,
    private readonly userRoleRepository: UserRoleRepository,
    private readonly permissionRepository: PermissionRepository,
    private readonly rolePermissionRepository: RolePermissionRepository,
    private readonly accessControlService: AccessControlService,
    private readonly accessCache: AccessCacheService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  async listPermissions() {
    await this.permissionRepository.syncRegistry();
    const permissions = await this.permissionRepository.findAll();
    const dbPermissionKeys = new Set(permissions.map((p) => p.key));

    return PERMISSION_REGISTRY.map((permission) => ({
      ...permission,
      existsInDb: dbPermissionKeys.has(permission.key),
    }));
  }

  async listRoles() {
    const roles = await this.roleRepository.findAllLean();

    return Promise.all(
      roles.map(async (role) => ({
        id: role._id.toString(),
        name: role.name,
        description: role.description || '',
        isSystem: !!role.isSystem,
        isActive: role.isActive !== false,
        permissionCount: await this.rolePermissionRepository.countByRoleId(
          role._id as Types.ObjectId,
        ),
        userCount: await this.userRoleRepository.countByRoleId(
          role._id as Types.ObjectId,
        ),
        createdAt: (role as any).createdAt,
        updatedAt: (role as any).updatedAt,
      })),
    );
  }

  async createRole(dto: CreateRoleRequestDto) {
    const name = dto.name.trim().toLowerCase();
    const existed = await this.roleRepository.findByName(name);
    if (existed) throw new ConflictException('Role name already exists.');

    const role = await this.roleRepository.createRole({
      name,
      description: dto.description?.trim(),
      isActive: dto.isActive ?? true,
      isSystem: false,
    });

    return this.mapRole(role);
  }

  async updateRole(roleId: string, dto: UpdateRoleRequestDto) {
    this.ensureValidObjectId(roleId, 'Role id is invalid.');
    const role = await this.getRoleOrThrow(roleId);
    this.ensureMutableRole(role);

    let newName = role.name;
    if (dto.name) {
      const trimmedName = dto.name.trim().toLowerCase();
      if (trimmedName !== role.name) {
        const existed = await this.roleRepository.findByName(trimmedName);
        if (existed) throw new ConflictException('Role name already exists.');
        newName = trimmedName;
      }
    }

    const updated = await this.roleRepository.updateRole(roleId, {
      name: newName,
      description: dto.description?.trim(),
      isActive: dto.isActive,
    });
    if (!updated) throw new NotFoundException('Role not found.');

    await this.accessCache.invalidateRoleUsers(new Types.ObjectId(roleId));
    return this.mapRole(updated);
  }

  async deleteRole(roleId: string): Promise<void> {
    this.ensureValidObjectId(roleId, 'Role id is invalid.');
    const role = await this.getRoleOrThrow(roleId);
    this.ensureMutableRole(role);

    const userCount = await this.userRoleRepository.countByRoleId(role._id);
    if (userCount > 0) {
      throw new ConflictException('Cannot delete a role assigned to users.');
    }

    await this.rolePermissionRepository.deleteByRoleId(role._id);
    await this.roleRepository.delete(roleId);
  }

  async replaceRolePermissions(
    roleId: string,
    dto: ReplaceRolePermissionsRequestDto,
  ) {
    this.ensureValidObjectId(roleId, 'Role id is invalid.');
    const role = await this.getRoleOrThrow(roleId);
    // Cho phép thay đổi quyền của role hệ thống, ngoại trừ admin
    this.ensureMutableRole(role, true);

    const rawKeys = dto.permissionKeys.map((key) => key.trim().toLowerCase());
    const permissionKeys = [...new Set(rawKeys)];
    this.ensureUserRoleDoesNotManageAccess(role.name, permissionKeys);

    const unknownKeys = permissionKeys.filter(
      (key) => !isKnownPermissionKey(key),
    );
    if (unknownKeys.length) {
      throw new BadRequestException(
        `Unknown permissions: ${unknownKeys.join(', ')}`,
      );
    }

    await this.permissionRepository.syncRegistry();
    const permissions =
      await this.permissionRepository.findActiveByKeys(permissionKeys);
    if (permissions.length !== permissionKeys.length) {
      throw new BadRequestException(
        'Some permissions are inactive or missing.',
      );
    }

    await this.rolePermissionRepository.replaceRolePermissions(
      role._id,
      permissions.map((permission) => permission._id as Types.ObjectId),
    );
    await this.accessCache.invalidateRoleUsers(role._id);

    return this.getRolePermissions(roleId);
  }

  async getUserRoles(userId: string) {
    await this.ensureUserExists(userId);
    const roleIds = await this.userRoleRepository.findRoleIdsByUserId(
      new Types.ObjectId(userId),
    );
    const roles = roleIds.length
      ? await this.roleRepository.findByIds(roleIds)
      : [];

    return roles.map((role) => this.mapRole(role));
  }

  async replaceUserRoles(userId: string, dto: ReplaceUserRolesRequestDto) {
    await this.ensureUserExists(userId);
    const roleIds = dto.roleIds.map((roleId) => new Types.ObjectId(roleId));
    const activeRoleCount = roleIds.length
      ? await this.roleRepository.findByIds(roleIds)
      : [];

    if (activeRoleCount.length !== roleIds.length) {
      throw new BadRequestException('Some roles are inactive or missing.');
    }

    await this.userRoleRepository.replaceUserRoles(
      new Types.ObjectId(userId),
      roleIds,
    );
    await this.accessCache.invalidateUser(userId);

    return this.getUserRoles(userId);
  }

  async getUserEffectivePermissions(userId: string) : Promise<EffectivePermissions> {
    await this.ensureUserExists(userId);
    await this.accessCache.invalidateUser(userId);
    const effective = await this.accessControlService.getEffectivePermissions(userId);
    
    const permissionKeys = new Set(effective.permissions);
    return PERMISSION_REGISTRY.filter((p) => permissionKeys.has(p.key));
  }

  async getRolePermissions(roleId: string) {
    const role = await this.getRoleOrThrow(roleId);
    const permissionIds =
      await this.rolePermissionRepository.findPermissionIdsByRoleIds([
        role._id,
      ]);
    const permissions = permissionIds.length
      ? await this.permissionRepository.findActiveByIds(permissionIds)
      : [];

    return {
      role: this.mapRole(role),
      permissions: permissions.map((permission) => permission.key),
    };
  }

  private async getRoleOrThrow(roleId: string) {
    const role = await this.roleRepository.findById(roleId);
    if (!role) throw new NotFoundException('Role not found.');
    return role;
  }

  private ensureMutableRole(role: { isSystem?: boolean, name?: string }, isPermissionChange = false) {
    if (role.isSystem) {
      if (isPermissionChange && role.name === 'admin') {
        throw new ForbiddenException('System admin role permissions cannot be modified.');
      } else if (!isPermissionChange) {
        throw new ForbiddenException('System roles cannot be modified.');
      }
    }
  }

  private ensureUserRoleDoesNotManageAccess(
    roleName: string,
    permissionKeys: string[],
  ) {
    if (roleName !== RESTRICTED_USER_ROLE_NAME) return;

    const forbiddenKeys = permissionKeys.filter((key) => {
      const [, resource] = key.split(':');
      return isForbiddenForUserRole({ key, resource });
    });

    if (forbiddenKeys.length) {
      throw new ForbiddenException(
        `Role user cannot be assigned access management permissions: ${forbiddenKeys.join(', ')}`,
      );
    }
  }

  private async ensureUserExists(userId: string) {
    this.ensureValidObjectId(userId, 'User id is invalid.');
    const user = await this.userModel.exists({
      _id: new Types.ObjectId(userId),
    });
    if (!user) throw new NotFoundException('User not found.');
  }

  private ensureValidObjectId(id: string, message: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException(message);
  }

  private mapRole(role: any) {
    return {
      id: role._id.toString(),
      name: role.name,
      description: role.description || '',
      isSystem: !!role.isSystem,
      isActive: role.isActive !== false,
      createdAt: role.createdAt,
      updatedAt: role.updatedAt,
    };
  }
}
