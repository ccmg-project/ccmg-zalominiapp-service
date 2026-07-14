import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  UserLearningStreak,
  UserLearningStreakDocument,
} from '../schemas/user-learning-streak.schema';

export interface UserLearningStreakUpdate {
  currentStreakDays: number;
  longestStreakDays: number;
  lastActivityDateKey: string;
  awardedMilestones: number[];
}

@Injectable()
export class UserLearningStreakRepository {
  constructor(
    @InjectModel(UserLearningStreak.name)
    private readonly streakModel: Model<UserLearningStreakDocument>,
  ) {}

  async findByUserId(
    userId: Types.ObjectId,
  ): Promise<UserLearningStreak | null> {
    return this.streakModel.findOne({ userId }).lean().exec();
  }

  async create(input: {
    userId: Types.ObjectId;
    currentStreakDays: number;
    longestStreakDays: number;
    lastActivityDateKey: string;
    awardedMilestones: number[];
  }): Promise<UserLearningStreak> {
    return this.streakModel.create(input);
  }

  async updateByUserId(
    userId: Types.ObjectId,
    update: UserLearningStreakUpdate,
  ): Promise<UserLearningStreak> {
    return this.streakModel
      .findOneAndUpdate(
        { userId },
        { $set: update },
        { new: true, upsert: true },
      )
      .orFail()
      .lean()
      .exec();
  }

  async setAwardedMilestones(
    userId: Types.ObjectId,
    awardedMilestones: number[],
  ): Promise<UserLearningStreak> {
    return this.streakModel
      .findOneAndUpdate(
        { userId },
        { $set: { awardedMilestones } },
        { new: true },
      )
      .orFail()
      .lean()
      .exec();
  }
}
