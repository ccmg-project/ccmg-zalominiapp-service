import { AuthProvider } from 'src/modules/users/schemas/user.schema';

export type RoleCode = 'user' | 'law' | 'admin';

export interface AccessJwtPayload {
  sub: string;
  provider: AuthProvider;
  roles: RoleCode[];
  type: 'access';
  sessionId: string;
  iat?: number;
  exp?: number;
}

export interface RefreshJwtPayload {
  sub: string;
  type: 'refresh';
  sessionId: string;
  iat?: number;
  exp?: number;
}

export type JwtPayload = AccessJwtPayload | RefreshJwtPayload;
