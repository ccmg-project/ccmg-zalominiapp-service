import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from '../schemas/user.schema';

@Injectable()
export class UserRepository {
  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {}

  // tìm user theo zaloId
  async findByZaloId(zaloId: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ zaloId }).exec();
  }

  // lấy toàn bộ user
  async findAll(): Promise<UserDocument[]> {
    return this.userModel.find().exec();
  }

  // tạo hoặc cập nhật user
  async createOrUpdate(
    zaloId: string,
    data: Partial<User>,
  ): Promise<UserDocument> {
    return this.userModel
      .findOneAndUpdate({ zaloId }, { $set: data }, { upsert: true, new: true })
      .exec();
  }
}
