// src/auth/interfaces/auth.interface.ts
import { Gender, AuthProvider } from '../../user/schemas/user.schema';

export interface UserDto {
  id: string;
  email?: string;
  name: string;
  phoneNumber?: string;
  gender?: Gender;
  bod?: Date;
  avatar?: string;
  provider: AuthProvider;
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
