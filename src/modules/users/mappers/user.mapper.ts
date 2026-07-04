// src/users/mappers/user.mapper.ts
import { UserDocument } from '../schemas/user.schema';
import { UserDto } from '../../auth/interfaces/auth.interface';

export function mapToUserDto(
  user: UserDocument,
): UserDto {
  return {
    id: user._id.toString(),
    email: user.email,
    username: user.username,
    name: user.name,
    displayName: user.displayName,
    phoneNumber: user.phoneNumber,
    gender: user.gender,
    bod: user.bod,
    avatar: user.avatar,
    provider: user.provider,
    status: user.status,
    zaloId: user.zaloId,
    createdAt: (user as any).createdAt,
  };
}
