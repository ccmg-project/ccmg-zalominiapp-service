import type { AuthTokenOptions } from '../services/auth-token.service';

// Cấu hình token mặc định cho luồng người dùng thường.
export const USER_TOKEN_OPTIONS: AuthTokenOptions = {
  accessExpiresIn: 3600,
  refreshExpiresIn: '30d',
  tokenContext: 'user',
};
