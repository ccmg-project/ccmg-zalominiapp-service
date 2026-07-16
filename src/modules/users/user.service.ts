// src/users/user.service.ts
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Types } from 'mongoose';
import { UserRepository } from './repositories/user.repository';
import { UserDto } from 'src/modules/auth/public-api';
import { UpdateProfileRequestDto } from './dto/request/update-profile.request.dto';
import { mapToUserDto } from './mappers/user.mapper';
import { AdminUserQueryRequestDto } from './dto/request/admin-user-query.request.dto';
import { AdminUpdateUserRequestDto } from './dto/request/admin-update-user.request.dto';
import {
  isValidVietnamPhoneNumber,
  normalizeVietnamPhoneNumber,
} from 'src/common/utils/vietnam-phone.util';

@Injectable()
export class UserService {
  private readonly saltRounds = 10;

  constructor(private readonly userRepository: UserRepository) {}

  /**
   * Lấy hồ sơ cá nhân của user đang đăng nhập.
   */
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

  /**
   * Lấy danh sách user cho màn quản trị kèm phân trang và thống kê trạng thái.
   */
  async listAdminUsers(query: AdminUserQueryRequestDto) {
    const result = await this.userRepository.findAdminUsers({
      page: query.page,
      limit: query.limit,
      search: query.search,
      platform: query.platform,
    });

    return {
      ...result,
      data: result.data.map((user) => this.mapAdminUserResponse(user)),
    };
  }

  /**
   * Lấy chi tiết user theo id, không trả dữ liệu nhạy cảm.
   */
  async getAdminUserById(userId: string) {
    this.ensureValidObjectId(userId);
    const user = await this.userRepository.findAdminUserById(userId);
    if (!user) throw new NotFoundException('Không tìm thấy người dùng.');
    const data = mapToUserDto(user);

    return {
      ...data,
      googleId: user.googleId || null,
      facebookId: user.facebookId || null,
      appleId: user.appleId || null,
      updatedAt: (user as any).updatedAt,
    };
  }

  /**
   * Cập nhật user từ màn quản trị và chuẩn hóa dữ liệu trước khi ghi DB.
   */
  async updateAdminUser(userId: string, dto: AdminUpdateUserRequestDto) {
    this.ensureValidObjectId(userId);
    const updateQuery = await this.buildAdminUserUpdateQuery(dto);
    const user = await this.userRepository.updateAdminUser(userId, updateQuery);
    if (!user) throw new NotFoundException('Không tìm thấy người dùng.');
    return this.mapAdminUserResponse(user);
  }

  /**
   * Xóa user theo id từ màn quản trị.
   */
  async deleteAdminUser(userId: string): Promise<void> {
    this.ensureValidObjectId(userId);
    const user = await this.userRepository.findAdminUserById(userId);
    if (!user) throw new NotFoundException('Không tìm thấy người dùng.');
    await this.userRepository.deleteById(userId);
  }

  private async buildAdminUserUpdateQuery(dto: AdminUpdateUserRequestDto) {
    const setData: Record<string, unknown> = {};
    const unsetData: Record<string, 1> = {};

    // Các trường chuỗi rỗng/null cần unset để không đụng unique sparse index.
    this.assignOptionalUniqueField(
      setData,
      unsetData,
      'email',
      dto.email,
      true,
    );
    this.assignOptionalUniqueField(
      setData,
      unsetData,
      'username',
      dto.username,
      true,
    );
    this.assignOptionalUniqueField(setData, unsetData, 'zaloId', dto.zaloId);
    this.assignOptionalUniqueField(
      setData,
      unsetData,
      'googleId',
      dto.googleId,
    );
    this.assignOptionalUniqueField(
      setData,
      unsetData,
      'facebookId',
      dto.facebookId,
    );
    this.assignOptionalUniqueField(setData, unsetData, 'appleId', dto.appleId);

    if (dto.name !== undefined) setData.name = this.cleanString(dto.name);
    if (dto.displayName !== undefined) {
      setData.displayName = this.cleanString(dto.displayName);
    }
    if (dto.gender !== undefined) setData.gender = dto.gender || 'other';
    if (dto.provider !== undefined) setData.provider = dto.provider || 'email';
    if (dto.status !== undefined) setData.status = dto.status || 'inactive';
    if (dto.bod !== undefined) setData.bod = dto.bod ? new Date(dto.bod) : null;
    if (dto.avatar !== undefined) setData.avatar = this.cleanString(dto.avatar);

    if (dto.phoneNumber !== undefined) {
      const phoneNumber = normalizeVietnamPhoneNumber(dto.phoneNumber);
      if (!isValidVietnamPhoneNumber(phoneNumber)) {
        throw new BadRequestException('Số điện thoại không hợp lệ.');
      }
      setData.phoneNumber = phoneNumber;
    }

    if (dto.password) {
      setData.password = await bcrypt.hash(
        dto.password.trim(),
        this.saltRounds,
      );
    }

    const updateQuery: Record<string, unknown> = {};
    if (Object.keys(setData).length > 0) updateQuery.$set = setData;
    if (Object.keys(unsetData).length > 0) updateQuery.$unset = unsetData;

    if (Object.keys(updateQuery).length === 0) {
      throw new BadRequestException('Không có dữ liệu hợp lệ để cập nhật.');
    }

    return updateQuery;
  }

  private assignOptionalUniqueField(
    setData: Record<string, unknown>,
    unsetData: Record<string, 1>,
    field: string,
    value?: string | null,
    shouldLowercase = false,
  ) {
    if (value === undefined) return;

    const normalizedValue = this.cleanString(value);
    if (!normalizedValue) {
      unsetData[field] = 1;
      return;
    }

    setData[field] = shouldLowercase
      ? normalizedValue.toLowerCase()
      : normalizedValue;
  }

  private cleanString(value?: string | null): string {
    return value?.toString().trim() || '';
  }

  private ensureValidObjectId(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID người dùng không hợp lệ.');
    }
  }

  private mapAdminUserResponse(user: any) {
    return {
      id: user._id?.toString(),
      username: user.username || '',
      displayName: user.displayName || user.name,
      name: user.name,
      email: user.email || '',
      phoneNumber: user.phoneNumber || '',
      gender: user.gender || 'other',
      bod: user.bod ?? null,
      avatar: user.avatar || '',
      provider: user.provider,
      zaloId: user.zaloId || null,
      googleId: user.googleId || null,
      facebookId: user.facebookId || null,
      appleId: user.appleId || null,
      status: user.status,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}
