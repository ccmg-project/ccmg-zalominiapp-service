// src/user/user.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { UserRepository } from './repositories/user.repository';
import { UserDto } from '../auth/interfaces/auth.interface';
import { UpdateProfileRequestDto } from '../auth/dto/request/update-profile.request.dto';
import { mapToUserDto } from './mappers/user.mapper';

@Injectable()
export class UserService {
  constructor(private readonly userRepository: UserRepository) {}

  async getProfile(userId: string): Promise<UserDto> {
    const user = await this.userRepository.findById(userId);
    if (!user) throw new NotFoundException('Người dùng không tồn tại');
    return mapToUserDto(user);
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileRequestDto,
  ): Promise<UserDto> {
    const updated = await this.userRepository.updateProfile(userId, dto);
    if (!updated) throw new NotFoundException('Người dùng không tồn tại');
    return mapToUserDto(updated);
  }
}
