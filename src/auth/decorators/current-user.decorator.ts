// src/auth/decorators/current-user.decorator.ts
import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';
import { UserDto } from '../interfaces/auth.interface';

/**
 * Extract the authenticated user (or a specific field) from the request.
 *
 * JwtAuthGuard must run first — it populates `request.user` with a `UserDto`.
 *
 * @example
 * // Get the full user object
 * @Get('me')
 * getMe(@CurrentUser() user: UserDto) { ... }
 *
 * @example
 * // Get a single field by key
 * @Get('my-sets')
 * getMySets(@CurrentUser('uid') userId: string) { ... }
 */
export const CurrentUser = createParamDecorator(
  (field: keyof UserDto | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<Request>();
    const user = request['user'] as UserDto | undefined;

    if (!user) return undefined;
    return field ? user[field] : user;
  },
);
