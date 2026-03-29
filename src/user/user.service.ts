// src/user/services/user.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { UserRepository } from './repositories/user.repository';
import { AuthService } from 'src/auth/auth.service';
import { UserDto } from 'src/auth/interfaces/auth.interface';
import { UpdateProfileRequestDto } from 'src/auth/dto/request/update-profile.request.dto';


@Injectable()
export class UserService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly authService: AuthService, // để dùng mapToUserDto
  ) {}

  async getProfile(userId: string): Promise<UserDto> {
    const user = await this.userRepository.findById(userId);
    if (!user) throw new NotFoundException('Người dùng không tồn tại');
    return this.authService.mapToUserDto(user);
  }

  async updateProfile(userId: string, dto: UpdateProfileRequestDto): Promise<UserDto> {
    const updated = await this.userRepository.updateProfile(userId, dto);
    if (!updated) throw new NotFoundException('Người dùng không tồn tại');
    return this.authService.mapToUserDto(updated);
  }
}