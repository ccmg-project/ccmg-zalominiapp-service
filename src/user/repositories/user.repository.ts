// src/user/repositories/user.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument, AuthProvider } from '../schemas/user.schema';
import { UpdateProfileRequestDto } from 'src/auth/dto/request/update-profile.request.dto';
import { UserPaginationRequestDto } from '../dto/request/user-pagination.request.dto';

@Injectable()
export class UserRepository {
  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {}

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

  // Refresh token management
  async addRefreshToken(userId: string, hashedToken: string): Promise<void> {
    await this.userModel.findByIdAndUpdate(userId, {
      $push: { refreshTokens: hashedToken },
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
}
