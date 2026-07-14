import { ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AccessControlService } from './access-control.service';

describe('AccessControlService', () => {
  const userId = new Types.ObjectId().toString();
  const roleId = new Types.ObjectId();
  const permissionId = new Types.ObjectId();

  function createService(overrides: Record<string, any> = {}) {
    const roleRepository = {
      findByIds: jest.fn().mockResolvedValue([
        {
          _id: roleId,
          name: 'editor',
        },
      ]),
    };
    const userRoleRepository = {
      findRoleIdsByUserId: jest.fn().mockResolvedValue([roleId]),
    };
    const permissionRepository = {
      findActiveByIds: jest.fn().mockResolvedValue([
        {
          _id: permissionId,
          key: 'read:courses',
          action: 'read',
          resource: 'courses',
        },
        {
          _id: permissionId,
          key: 'read:courses',
          action: 'read',
          resource: 'courses',
        },
      ]),
      findPermissionsByRoleIds: jest.fn().mockResolvedValue([]),
    };
    const rolePermissionRepository = {
      findPermissionIdsByRoleIds: jest.fn().mockResolvedValue([permissionId]),
    };
    const accessCache = {
      get: jest.fn().mockResolvedValue(undefined),
      set: jest.fn().mockResolvedValue(undefined),
    };

    const service = new AccessControlService(
      overrides.roleRepository || roleRepository,
      overrides.userRoleRepository || userRoleRepository,
      overrides.permissionRepository || permissionRepository,
      overrides.rolePermissionRepository || rolePermissionRepository,
      overrides.accessCache || accessCache,
    );

    return {
      service,
      roleRepository,
      userRoleRepository,
      permissionRepository,
      rolePermissionRepository,
      accessCache,
    };
  }

  it('returns cached effective permissions without querying repositories', async () => {
    const cached = {
      roles: ['admin'],
      permissions: ['read:courses'],
      isAdmin: true,
    };
    const { service, userRoleRepository } = createService({
      accessCache: {
        get: jest.fn().mockResolvedValue(cached),
        set: jest.fn(),
      },
    });

    await expect(service.getEffectivePermissions(userId)).resolves.toEqual(
      cached,
    );
    expect(userRoleRepository.findRoleIdsByUserId).not.toHaveBeenCalled();
  });

  it('resolves and deduplicates active permissions from role permissions', async () => {
    const { service, accessCache } = createService();

    await expect(service.getEffectivePermissions(userId)).resolves.toEqual({
      roles: ['editor'],
      permissions: ['read:courses'],
      isAdmin: false,
    });
    expect(accessCache.set).toHaveBeenCalledWith(userId, {
      roles: ['editor'],
      permissions: ['read:courses'],
      isAdmin: false,
    });
  });

  it('falls back to legacy role permissions before migration is complete', async () => {
    const { service, permissionRepository } = createService({
      rolePermissionRepository: {
        findPermissionIdsByRoleIds: jest.fn().mockResolvedValue([]),
      },
      permissionRepository: {
        findActiveByIds: jest.fn(),
        findPermissionsByRoleIds: jest
          .fn()
          .mockResolvedValue([{ action: 'update', resource: 'questions' }]),
      },
    });

    await expect(service.can(userId, ['update:questions'])).resolves.toBe(true);
    expect(permissionRepository.findActiveByIds).not.toHaveBeenCalled();
  });

  it('throws when user has no role', async () => {
    const { service } = createService({
      userRoleRepository: {
        findRoleIdsByUserId: jest.fn().mockResolvedValue([]),
      },
    });

    await expect(
      service.getEffectivePermissions(userId),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
