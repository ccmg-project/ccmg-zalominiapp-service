import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, PipelineStage, Types } from 'mongoose';
import {
  RankedProfileRow,
  RankingProfileUpdate,
} from '../interfaces/ranking-repository.interface';
import { TierDefinition } from '../interfaces/ranking.interface';
import {
  UserRankingProfile,
  UserRankingProfileDocument,
} from '../schemas/user-ranking-profile.schema';

@Injectable()
export class UserRankingProfileRepository {
  constructor(
    @InjectModel(UserRankingProfile.name)
    private readonly profileModel: Model<UserRankingProfileDocument>,
  ) {}

  async getOrCreate(
    userId: Types.ObjectId,
    baseTier: TierDefinition,
    now: Date,
    session?: ClientSession,
  ): Promise<UserRankingProfile> {
    return this.profileModel
      .findOneAndUpdate(
        { userId },
        {
          $setOnInsert: this.buildDefaultProfile(userId, baseTier, now),
        },
        { upsert: true, new: true, setDefaultsOnInsert: true, session },
      )
      .lean()
      .exec();
  }

  async findByUserId(
    userId: Types.ObjectId,
  ): Promise<UserRankingProfile | null> {
    return this.profileModel.findOne({ userId }).lean().exec();
  }

  async updateProfile(
    userId: Types.ObjectId,
    update: RankingProfileUpdate,
    session?: ClientSession,
  ): Promise<void> {
    await this.profileModel
      .updateOne({ userId }, { $set: update }, { session })
      .exec();
  }

  async aggregateRankedProfiles(limit: number): Promise<RankedProfileRow[]> {
    const pipeline: PipelineStage[] = [
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          as: 'user',
        },
      },
      { $unwind: '$user' },
      {
        $sort: {
          tierOrder: -1,
          totalPoints: -1,
          tierReachedAt: 1,
          lastPointEarnedAt: 1,
          'user.createdAt': 1,
        },
      },
      {
        $project: {
          userId: 1,
          totalPoints: 1,
          tierCode: 1,
          tierName: 1,
          tierOrder: 1,
          tierReachedAt: 1,
          lastPointEarnedAt: 1,
          userCreatedAt: '$user.createdAt',
          avatar: '$user.avatar',
          displayName: {
            $ifNull: ['$user.displayName', '$user.name'],
          },
        },
      },
    ];

    if (limit > 0) {
      pipeline.push({ $limit: limit });
    }

    return this.profileModel.aggregate<RankedProfileRow>(pipeline).exec();
  }

  private buildDefaultProfile(
    userId: Types.ObjectId,
    baseTier: TierDefinition,
    now: Date,
  ) {
    return {
      userId,
      totalPoints: 0,
      tierCode: baseTier.code,
      tierName: baseTier.name,
      tierOrder: baseTier.order,
      tierReachedAt: now,
      lastPointEarnedAt: now,
    };
  }
}
