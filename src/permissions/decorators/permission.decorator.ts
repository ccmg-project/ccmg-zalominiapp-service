// src/auth/decorators/permissions.decorator.ts
import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'permissions';

/**
 * Declare which permissions are required to access a route.
 * Format: '<action>:<resource>'
 *
 * @example
 * @Permissions('read:essays', 'create:essays')
 * @Post()
 * createEssay() { ... }
 */
export const Permissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
