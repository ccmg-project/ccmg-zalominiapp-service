// src/auth/decorators/is-public.decorator.ts
import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Mark a route as publicly accessible (no JWT required).
 *
 * @example
 * @IsPublic()
 * @Get('health')
 * health() { return 'ok'; }
 */
export const IsPublic = () => SetMetadata(IS_PUBLIC_KEY, true);
