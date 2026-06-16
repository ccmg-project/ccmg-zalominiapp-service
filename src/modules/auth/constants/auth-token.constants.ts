import type { ConfigService } from '@nestjs/config';
import type { AuthTokenOptions } from '../services/auth-token.service';

export function getUserTokenOptions(
  configService: ConfigService,
): AuthTokenOptions {
  return {
    accessExpiresIn:
      configService.get<string>('auth.jwt.accessExpiresIn') || '1h',
    refreshExpiresIn:
      configService.get<string>('auth.jwt.refreshExpiresIn') || '30d',
  };
}
