// src/user/repositories/user.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument, AuthProvider } from '../schemas/user.schema';
import { UpdateProfileRequestDto } from 'src/auth/dto/request/update-profile.request.dto';
import { UserPaginationRequestDto } from '../dto/request/user-pagination.request.dto';
import {
  UserRole,
  UserRoleDocument,
} from 'src/user-roles/schemas/user-role.schema';
import { Role, RoleDocument } from 'src/roles/schemas/role.schema';
import {
  Permission,
  PermissionDocument,
} from 'src/permissions/schemas/permission.schema';

@Injectable()
export class UserRepository {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(UserRole.name)
    private readonly userRoleModel: Model<UserRoleDocument>,
    @InjectModel(Role.name) private readonly roleModel: Model<RoleDocument>,
    @InjectModel(Permission.name)
    private readonly permissionModel: Model<PermissionDocument>,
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

    const roleIds = userRoles.map((ur) => ur.roleId);

    const roles = await this.roleModel
      .find({ _id: { $in: roleIds } })
      .lean<{ name: string }[]>(); // ✅ type hint

    const roleNames = roles.map((r) => r.name);

    const permissions = await this.permissionModel
      .find({ roleId: { $in: roleIds }, allowed: true })
      .lean<{ action: string; resource: string }[]>(); // ✅ type hint

    const permissionStrings: string[] = permissions.map(
      (p) => `${p.action}:${p.resource}`,
    );

    return { roles: roleNames, permissions: permissionStrings };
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

  async removeRefreshToken(userId: string, hashedToken: string): Promise<void> {
    await this.userModel.findByIdAndUpdate(userId, {
      $pull: { refreshTokens: hashedToken },
    });
  }

  async clearAllRefreshTokens(userId: string): Promise<void> {
    await this.userModel.findByIdAndUpdate(userId, {
      $set: { refreshTokens: [] },
    });
  }

  async hasRefreshToken(userId: string, hashedToken: string): Promise<boolean> {
    const user = await this.userModel.findOne({
      _id: userId,
      refreshTokens: hashedToken,
    });
    return !!user;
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
}
