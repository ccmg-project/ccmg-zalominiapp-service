import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { RoleRepository } from 'src/modules/roles/repositories/role.repository';
import { UserRoleRepository } from 'src/modules/user-roles/repositories/user-role.repository';

@Injectable()
export class AuthRoleService {
  private readonly defaultUserRoleName = 'user';

  constructor(
    private readonly roleRepository: RoleRepository,
    private readonly userRoleRepository: UserRoleRepository,
  ) {}

  /**
   * Bảo đảm user có role mặc định sau khi đăng ký hoặc đăng nhập bằng social.
   */
  async ensureDefaultUserRole(userId: Types.ObjectId): Promise<void> {
    const defaultRole = await this.roleRepository.findByName(
      this.defaultUserRoleName,
    );
    if (!defaultRole) return;

    // Không tạo trùng mapping role nếu user đã được gán từ trước.
    const existedUserRole =
      await this.userRoleRepository.existsByUserIdAndRoleId(
        userId,
        defaultRole._id,
      );
    if (existedUserRole) return;

    // Tạo mapping user-role để các guard permission đọc được quyền của user.
    await this.userRoleRepository.create({
      userId,
      roleId: defaultRole._id,
    });
  }
}
