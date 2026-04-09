// src/auth/interfaces/auth.interface.ts
import { Gender, AuthProvider } from '../../user/schemas/user.schema';

import { Permission } from '../enums/permission.enum';

export interface UserDto {
  uid: string;
  email?: string;
  name: string;
  phoneNumber?: string;
  gender?: Gender;
  bod?: Date;
  avatar?: string;
  provider: AuthProvider;
  roles?: string[];
  permissions?: Permission[];
  zaloId?: string;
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