import { BadRequestException, Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { RankedProfileRow } from '../interfaces/ranking-repository.interface';
import { UserRankingProfileRepository } from '../repositories/user-ranking-profile.repository';
import { RankingConfigService } from './ranking-config.service';

@Injectable()
export class LeaderboardService {
  constructor(
    private readonly profileRepository: UserRankingProfileRepository,
    private readonly rankingConfigService: RankingConfigService,
  ) {}

  async getTop(limit = 100) {
    const rows = await this.profileRepository.aggregateRankedProfiles(
      Math.min(Math.max(Number(limit) || 100, 1), 100),
    );
    return rows.map((row, index) => this.mapRankedProfile(row, index + 1));
  }

  async getMyRanking(userId: string) {
    this.assertObjectId(userId, 'Invalid userId.');
    const allRows = await this.profileRepository.aggregateRankedProfiles(0);
    const index = allRows.findIndex((row) => row.userId?.toString() === userId);
    if (index < 0) {
      return {
        rank: null,
        pointsToOvertakePrevious: null,
      };
    }

    const current = this.mapRankedProfile(allRows[index], index + 1);
    const previous =
      index > 0 ? this.mapRankedProfile(allRows[index - 1], index) : null;

    return {
      ...current,
      pointsToOvertakePrevious: previous
        ? Math.max(previous.totalPoints - current.totalPoints + 1, 0)
        : 0,
    };
  }

  async getProfileOverview(userId: string) {
    this.assertObjectId(userId, 'Invalid userId.');
    const profile = await this.profileRepository.findByUserId(
      new Types.ObjectId(userId),
    );
    if (!profile) return null;

    const config = await this.rankingConfigService.getConfig();
    const currentTier = this.rankingConfigService.resolveTier(
      profile.totalPoints,
      config.tiers,
    );
    const nextTier = this.rankingConfigService.getNextTier(
      currentTier,
      config.tiers,
    );
    const rank = await this.getMyRanking(userId);

    return {
      userId,
      totalPoints: profile.totalPoints,
      tier: currentTier,
      nextTier,
      progressToNextTier: nextTier
        ? {
            current: profile.totalPoints - currentTier.threshold,
            required: nextTier.threshold - currentTier.threshold,
            remaining: Math.max(nextTier.threshold - profile.totalPoints, 0),
          }
        : {
            current: profile.totalPoints - currentTier.threshold,
            required: 0,
            remaining: 0,
          },
      rank,
      lastPointEarnedAt: profile.lastPointEarnedAt,
    };
  }

  private mapRankedProfile(row: RankedProfileRow, rank: number) {
    return {
      rank,
      userId: row.userId?.toString(),
      displayName: row.displayName,
      avatar: row.avatar,
      tier: {
        code: row.tierCode,
        name: row.tierName,
        order: row.tierOrder,
      },
      totalPoints: row.totalPoints,
      tierReachedAt: row.tierReachedAt,
      lastPointEarnedAt: row.lastPointEarnedAt,
    };
  }

  private assertObjectId(id: string, message: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(message);
    }
  }
}
