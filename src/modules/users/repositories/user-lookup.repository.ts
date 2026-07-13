import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from '../schemas/user.schema';

@Injectable()
export class UserLookupRepository {
  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
  ) {}

  async existsById(userId: string | Types.ObjectId): Promise<boolean> {
    const objectId =
      userId instanceof Types.ObjectId ? userId : new Types.ObjectId(userId);
    return Boolean(await this.userModel.exists({ _id: objectId }).exec());
  }
}
