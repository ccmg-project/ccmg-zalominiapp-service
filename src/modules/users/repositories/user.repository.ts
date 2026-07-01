// src/users/repositories/user.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as bcrypt from 'bcrypt';
import {
  User,
  UserDocument,
  AuthProvider,
  UserStatus,
} from '../schemas/user.schema';
import { UpdateProfileRequestDto } from 'src/modules/auth/dto/request/update-profile.request.dto';
import { UserPaginationRequestDto } from '../dto/request/user-pagination.request.dto';
import {
  UserRole,
  UserRoleDocument,
} from 'src/modules/user-roles/schemas/user-role.schema';
import { Role, RoleDocument } from 'src/modules/roles/schemas/role.schema';
import {
  Permission,
  PermissionDocument,
} from 'src/modules/permissions/schemas/permission.schema';
import {
  RolePermission,
  RolePermissionDocument,
} from 'src/modules/permissions/schemas/role-permission.schema';

@Injectable()
export class UserRepository {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(UserRole.name)
    private readonly userRoleModel: Model<UserRoleDocument>,
    @InjectModel(Role.name) private readonly roleModel: Model<RoleDocument>,
    @InjectModel(Permission.name)
    private readonly permissionModel: Model<PermissionDocument>,
    @InjectModel(RolePermission.name)
    private readonly rolePermissionModel: Model<RolePermissionDocument>,
  ) {}

  async findById(id: string): Promise<UserDocument | null> {
    return this.userModel.findById(id).exec();
  }

  async findAll(query: UserPaginationRequestDto) {
    const page = query.page || 1;
    const limit = query.limit || 10;
    const skip = (page - 1) * limit;

    // build filter
    const filter: any = {};

    if (query.search) {
      const keyword = query.search.trim();

      filter.$or = [
        { email: { $regex: keyword, $options: 'i' } },
        { name: { $regex: keyword, $options: 'i' } },
        { phoneNumber: { $regex: keyword, $options: 'i' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.userModel
        .find(filter)
        .skip(skip)
        .limit(limit)
        .sort({ createdAt: -1 })
        .select('-password -refreshTokens') // 🔐 tránh lộ data nhạy cảm
        .exec(),

      this.userModel.countDocuments(filter),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        lastPage: Math.ceil(total / limit),
      },
    };
  }

  async findByEmail(email: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ email }).exec();
  }

  async findByUsername(username: string): Promise<UserDocument | null> {
    return this.userModel
      .findOne({ username: username.trim().toLowerCase() })
      .exec();
  }

  async findByUsernameOrEmail(value: string): Promise<UserDocument | null> {
    const normalizedValue = value.trim().toLowerCase();
    return this.userModel
      .findOne({
        $or: [{ username: normalizedValue }, { email: normalizedValue }],
      })
      .exec();
  }

  async findByZaloId(zaloId: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ zaloId }).exec();
  }

  async createEmailUser(data: {
    email: string;
    password: string;
    name: string;
    phoneNumber?: string;
    gender?: string;
    bod?: Date;
  }): Promise<UserDocument> {
    const user = new this.userModel({
      ...data,
      provider: AuthProvider.EMAIL,
    });
    return user.save();
  }

  async createOrUpdateZaloUser(
    zaloId: string,
    data: {
      name: string;
      avatar?: string;
      phoneNumber?: string;
    },
  ): Promise<UserDocument> {
    return this.userModel
      .findOneAndUpdate(
        { zaloId },
        {
          $set: { ...data, provider: AuthProvider.ZALO },
          $setOnInsert: { zaloId },
        },
        { upsert: true, new: true },
      )
      .exec();
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileRequestDto,
  ): Promise<UserDocument | null> {
    const updateData: Partial<User> = {};
    if (dto.name) updateData.name = dto.name;
    if (dto.phoneNumber) updateData.phoneNumber = dto.phoneNumber;
    if (dto.gender) updateData.gender = dto.gender as any;
    if (dto.bod) updateData.bod = new Date(dto.bod);
    if (dto.avatar) updateData.avatar = dto.avatar;

    return this.userModel
      .findByIdAndUpdate(userId, { $set: updateData }, { new: true })
      .exec();
  }

  async getRolesAndPermissions(userId: string): Promise<{
    roles: string[];
    permissions: string[];
  }> {
    const userRoles = await this.userRoleModel
      .find({ userId: new Types.ObjectId(userId) })
      .lean<{ roleId: Types.ObjectId }[]>();
    if (!userRoles.length) return { roles: [], permissions: [] };

    const roleIds = userRoles.map((userRole) => userRole.roleId);
    const roles = await this.roleModel
      .find({ _id: { $in: roleIds }, isActive: { $ne: false } })
      .lean<{ name: string }[]>();
    const roleNames = roles.map((role) => role.name);

    const rolePermissions = await this.rolePermissionModel
      .find({ roleId: { $in: roleIds } })
      .select('permissionId')
      .lean<{ permissionId: Types.ObjectId }[]>();

    const permissions = rolePermissions.length
      ? await this.permissionModel
          .find({
            _id: { $in: rolePermissions.map((item) => item.permissionId) },
            isActive: { $ne: false },
          })
          .lean<{ key?: string; action: string; resource: string }[]>()
      : await this.permissionModel
          .find({ roleId: { $in: roleIds }, allowed: true })
          .lean<{ key?: string; action: string; resource: string }[]>();

    const permissionStrings = permissions.map(
      (permission) =>
        permission.key || `${permission.action}:${permission.resource}`,
    );

    return {
      roles: [...new Set(roleNames)],
      permissions: [...new Set(permissionStrings)],
    };
  }

  // Refresh token management
  async addRefreshToken(userId: string, hashedToken: string): Promise<void> {
    await this.userModel.findByIdAndUpdate(userId, {
      $push: {
        refreshTokens: {
          $each: [hashedToken],
          $slice: -10, // Chỉ giữ lại 10 token mới nhất (LIFO)
        },
      },
    });
  }

  async removeRefreshToken(userId: string, refreshToken: string): Promise<void> {
    // Refresh token được hash bằng bcrypt nên cần tìm hash khớp trước khi $pull.
    const user = await this.userModel
      .findById(userId)
      .select('refreshTokens')
      .exec();
    const matchedToken = await this.findMatchingRefreshToken(
      refreshToken,
      user?.refreshTokens ?? [],
    );
    if (!matchedToken) return;

    await this.userModel.findByIdAndUpdate(userId, {
      $pull: { refreshTokens: matchedToken },
    });
  }

  async clearAllRefreshTokens(userId: string): Promise<void> {
    await this.userModel.findByIdAndUpdate(userId, {
      $set: { refreshTokens: [] },
    });
  }

  async hasRefreshToken(userId: string, refreshToken: string): Promise<boolean> {
    // bcrypt tạo salt mới mỗi lần hash, vì vậy không thể so sánh bằng equality.
    const user = await this.userModel
      .findById(userId)
      .select('refreshTokens')
      .exec();
    return !!(await this.findMatchingRefreshToken(
      refreshToken,
      user?.refreshTokens ?? [],
    ));
  }

  async findOneBy(
    filter: Record<string, unknown>,
  ): Promise<UserDocument | null> {
    return this.userModel.findOne(filter).exec();
  }

  async updateById(
    id: string,
    update: Partial<Record<string, unknown>>,
  ): Promise<UserDocument | null> {
    return this.userModel
      .findByIdAndUpdate(
        id,
        { $set: update },
        { new: true, runValidators: true },
      )
      .lean()
      .exec();
  }

  async createSocialUser(data: {
    googleId?: string;
    facebookId?: string;
    email?: string;
    name: string;
    avatar?: string;
    provider: AuthProvider;
  }): Promise<UserDocument> {
    return this.userModel.create(data);
  }

  async findAdminUsers(query: {
    page: number;
    limit: number;
    search?: string;
    platform?: string;
  }) {
    const page = query.page || 1;
    const limit = query.limit || 10;
    const skip = (page - 1) * limit;
    const filter: Record<string, unknown> = {};

    // Lọc theo nền tảng giúp màn quản trị phân biệt Zalo và app thường.
    if (query.platform === 'zalo') {
      filter.provider = AuthProvider.ZALO;
    }
    if (query.platform === 'flutter') {
      filter.provider = {
        $in: [
          AuthProvider.EMAIL,
          AuthProvider.GOOGLE,
          AuthProvider.FACEBOOK,
          AuthProvider.APPLE,
        ],
      };
    }

    if (query.search?.trim()) {
      const keyword = query.search.trim();
      filter.$or = [
        { email: { $regex: keyword, $options: 'i' } },
        { username: { $regex: keyword, $options: 'i' } },
        { name: { $regex: keyword, $options: 'i' } },
        { phoneNumber: { $regex: keyword, $options: 'i' } },
      ];
    }

    const [data, total, inactive] = await Promise.all([
      this.userModel
        .find(filter)
        .skip(skip)
        .limit(limit)
        .sort({ createdAt: -1 })
        .select('-password -refreshTokens')
        .exec(),
      this.userModel.countDocuments(filter),
      this.userModel.countDocuments({
        ...filter,
        status: UserStatus.INACTIVE,
      }),
    ]);

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: total > 0 ? Math.ceil(total / limit) : 1,
      },
      summary: {
        total,
        active: total - inactive,
        inactive,
      },
    };
  }

  async updateAdminUser(
    id: string,
    updateQuery: Record<string, unknown>,
  ): Promise<UserDocument | null> {
    return this.userModel
      .findByIdAndUpdate(id, updateQuery, {
        new: true,
        runValidators: true,
      })
      .select('-password -refreshTokens')
      .exec();
  }

  async deleteById(id: string): Promise<void> {
    await this.userModel.findByIdAndDelete(id).exec();
  }

  private async findMatchingRefreshToken(
    refreshToken: string,
    storedTokens: string[],
  ): Promise<string | null> {
    for (const storedToken of storedTokens) {
      if (await bcrypt.compare(refreshToken, storedToken)) {
        return storedToken;
      }
    }

    return null;
  }
}
