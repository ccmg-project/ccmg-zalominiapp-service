import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  UserCardProgress,
  UserCardProgressDocument,
} from '../schemas/user-card-progress.schema';

@Injectable()
export class UserCardProgressRepository {
  constructor(
    @InjectModel(UserCardProgress.name)
    private readonly progressModel: Model<UserCardProgressDocument>,
  ) {}

  async upsert(
    userId: string,
    cardId: string,
    data: Partial<Pick<UserCardProgress, 'isMarked' | 'isCompleted'>>,
  ): Promise<UserCardProgressDocument> {
    return this.progressModel
      .findOneAndUpdate(
        {
          userId: new Types.ObjectId(userId),
          cardId: new Types.ObjectId(cardId),
        },
        { $set: data },
        { upsert: true, new: true },
      )
      .exec();
  }

  async findByUserAndSet(
    userId: string,
    cardIds: string[],
  ): Promise<UserCardProgressDocument[]> {
    return this.progressModel
      .find({
        userId: new Types.ObjectId(userId),
        cardId: { $in: cardIds.map((id) => new Types.ObjectId(id)) },
      })
      .exec();
  }

  async deleteByCardIds(cardIds: Types.ObjectId[]): Promise<void> {
    await this.progressModel.deleteMany({ cardId: { $in: cardIds } }).exec();
  }
}
