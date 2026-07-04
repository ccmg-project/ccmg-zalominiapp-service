// src/auth/interfaces/auth.interface.ts
import {
  Gender,
  AuthProvider,
  UserStatus,
} from '../../users/schemas/user.schema';
import type { RoleCode } from './jwt-payload.interface';

export interface UserDto {
  id: string;
  sub?: string;
  email?: string;
  username?: string;
  name: string;
  displayName?: string;
  phoneNumber?: string;
  gender?: Gender;
  bod?: Date;
  avatar?: string;
  provider: AuthProvider;
  status?: UserStatus;
  zaloId?: string;
  roles?: RoleCode[];
  createdAt?: Date;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number; // seconds
}

export interface AuthResponse {
  user: UserDto;
  tokens: TokenPair;
}
