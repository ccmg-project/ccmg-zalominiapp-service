import { ForbiddenException } from '@nestjs/common';
import { PermissionGuard } from './permissions.guard';

describe('PermissionGuard', () => {
  function createContext(payload?: Record<string, unknown>) {
    return {
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({
        getRequest: () => ({
          jwtPayload: payload,
        }),
      }),
    } as any;
  }

  function createGuard(options: {
    isPublic?: boolean;
    permissions?: string[];
    can?: boolean;
  }) {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(options.isPublic)
        .mockReturnValueOnce(options.permissions),
    };
    const accessControlService = {
      can: jest.fn().mockResolvedValue(options.can ?? true),
    };

    return {
      guard: new PermissionGuard(reflector as any, accessControlService as any),
      reflector,
      accessControlService,
    };
  }

  it('allows public routes', async () => {
    const { guard, accessControlService } = createGuard({ isPublic: true });

    await expect(guard.canActivate(createContext())).resolves.toBe(true);
    expect(accessControlService.can).not.toHaveBeenCalled();
  });

  it('allows authenticated routes without declared permissions', async () => {
    const { guard, accessControlService } = createGuard({
      isPublic: false,
      permissions: [],
    });

    await expect(
      guard.canActivate(createContext({ sub: 'user-id' })),
    ).resolves.toBe(true);
    expect(accessControlService.can).not.toHaveBeenCalled();
  });

  it('allows when user has every required permission', async () => {
    const { guard, accessControlService } = createGuard({
      isPublic: false,
      permissions: ['read:courses'],
      can: true,
    });

    await expect(
      guard.canActivate(createContext({ sub: 'user-id' })),
    ).resolves.toBe(true);
    expect(accessControlService.can).toHaveBeenCalledWith('user-id', [
      'read:courses',
    ]);
  });

  it('rejects when jwt payload is missing', async () => {
    const { guard } = createGuard({
      isPublic: false,
      permissions: ['read:courses'],
    });

    await expect(guard.canActivate(createContext())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('rejects when user lacks a required permission', async () => {
    const { guard } = createGuard({
      isPublic: false,
      permissions: ['delete:users'],
      can: false,
    });

    await expect(
      guard.canActivate(createContext({ sub: 'user-id' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
