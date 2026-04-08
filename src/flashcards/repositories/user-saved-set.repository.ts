import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  UserSavedSet,
  UserSavedSetDocument,
} from '../schemas/user-saved-set.schema';

@Injectable()
export class UserSavedSetRepository {
  constructor(
    @InjectModel(UserSavedSet.name)
    private readonly savedSetModel: Model<UserSavedSetDocument>,
  ) {}

  async toggleSave(userId: string, setId: string): Promise<{ saved: boolean }> {
    const deleted = await this.savedSetModel
      .findOneAndDelete({
        userId: new Types.ObjectId(userId),
        setId: new Types.ObjectId(setId),
      })
      .exec();

    if (deleted) {
      return { saved: false };
    }

    await new this.savedSetModel({
      userId: new Types.ObjectId(userId),
      setId: new Types.ObjectId(setId),
    }).save();

    return { saved: true };
  }

  async findByUser(userId: string): Promise<UserSavedSetDocument[]> {
    return this.savedSetModel
      .find({ userId: new Types.ObjectId(userId) })
      .populate('setId')
      .exec();
  }

  async isSaved(userId: string, setId: string): Promise<boolean> {
    const doc = await this.savedSetModel
      .findOne({
        userId: new Types.ObjectId(userId),
        setId: new Types.ObjectId(setId),
      })
      .exec();
    return !!doc;
  }

  async deleteBySetId(setId: string): Promise<void> {
    await this.savedSetModel
      .deleteMany({ setId: new Types.ObjectId(setId) })
      .exec();
  }
}
