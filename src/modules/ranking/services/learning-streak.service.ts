import { BadRequestException, Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { RankingEventType } from '../interfaces/ranking.interface';
import { UserLearningStreakRepository } from '../repositories/user-learning-streak.repository';
import { UserLearningStreak } from '../schemas/user-learning-streak.schema';
import { RankingService } from './ranking.service';

const STREAK_MILESTONES = [3, 7, 15, 30];

export interface LearningStreakOverview {
  currentStreakDays: number;
  longestStreakDays: number;
  lastActivityDateKey: string | null;
  todayCompleted: boolean;
  awardedMilestones: number[];
  nextMilestone: number | null;
}

@Injectable()
export class LearningStreakService {
  constructor(
    private readonly streakRepository: UserLearningStreakRepository,
    private readonly rankingService: RankingService,
  ) {}

  async recordDailyLogin(
    userId: string,
    occurredAt = new Date(),
  ): Promise<LearningStreakOverview> {
    this.assertObjectId(userId, 'Invalid userId.');

    const userObjectId = new Types.ObjectId(userId);
    const dateKey = this.getLocalDateKey(occurredAt);
    const previousDateKey = this.getLocalDateKey(
      this.addLocalDays(occurredAt, -1),
    );

    let streak = await this.streakRepository.findByUserId(userObjectId);
    if (!streak) {
      streak = await this.streakRepository.create({
        userId: userObjectId,
        currentStreakDays: 1,
        longestStreakDays: 1,
        lastActivityDateKey: dateKey,
        awardedMilestones: [],
      });
    } else if (streak.lastActivityDateKey !== dateKey) {
      const isConsecutive = streak.lastActivityDateKey === previousDateKey;
      const currentStreakDays = isConsecutive
        ? streak.currentStreakDays + 1
        : 1;
      streak = await this.streakRepository.updateByUserId(userObjectId, {
        currentStreakDays,
        longestStreakDays: Math.max(
          streak.longestStreakDays,
          currentStreakDays,
        ),
        lastActivityDateKey: dateKey,
        awardedMilestones: isConsecutive
          ? (streak.awardedMilestones ?? [])
          : [],
      });
    }

    streak = await this.awardPendingMilestones(userId, userObjectId, streak);
    return this.toOverview(streak, occurredAt);
  }

  async getOverview(
    userId: string,
    occurredAt = new Date(),
  ): Promise<LearningStreakOverview> {
    this.assertObjectId(userId, 'Invalid userId.');

    const streak = await this.streakRepository.findByUserId(
      new Types.ObjectId(userId),
    );
    if (!streak) {
      return this.emptyOverview();
    }

    return this.toOverview(streak, occurredAt);
  }

  private async awardPendingMilestones(
    userId: string,
    userObjectId: Types.ObjectId,
    streak: UserLearningStreak,
  ): Promise<UserLearningStreak> {
    let awardedMilestones = streak.awardedMilestones ?? [];
    const pendingMilestones = STREAK_MILESTONES.filter(
      (milestone) =>
        milestone <= streak.currentStreakDays &&
        !awardedMilestones.includes(milestone),
    );
    if (!pendingMilestones.length) {
      return streak;
    }

    const streakStartDateKey = this.getStreakStartDateKey(streak);
    for (const milestone of pendingMilestones) {
      await this.rankingService.awardPoints({
        userId,
        eventType: RankingEventType.LEARNING_STREAK,
        sourceId: streak.lastActivityDateKey,
        idempotencyKey: `learning_streak:${userId}:${milestone}:${streakStartDateKey}`,
        metadata: { streakDays: milestone },
      });
      awardedMilestones = [...awardedMilestones, milestone].sort(
        (a, b) => a - b,
      );
      streak = await this.streakRepository.setAwardedMilestones(
        userObjectId,
        awardedMilestones,
      );
    }

    return streak;
  }

  private toOverview(
    streak: UserLearningStreak,
    occurredAt = new Date(),
  ): LearningStreakOverview {
    const todayDateKey = this.getLocalDateKey(occurredAt);
    const previousDateKey = this.getLocalDateKey(
      this.addLocalDays(occurredAt, -1),
    );
    const todayCompleted = streak.lastActivityDateKey === todayDateKey;
    const currentStreakDays =
      todayCompleted || streak.lastActivityDateKey === previousDateKey
        ? streak.currentStreakDays
        : 0;

    return {
      currentStreakDays,
      longestStreakDays: streak.longestStreakDays,
      lastActivityDateKey: streak.lastActivityDateKey,
      todayCompleted,
      awardedMilestones: streak.awardedMilestones ?? [],
      nextMilestone:
        STREAK_MILESTONES.find((milestone) => milestone > currentStreakDays) ??
        null,
    };
  }

  private emptyOverview(): LearningStreakOverview {
    return {
      currentStreakDays: 0,
      longestStreakDays: 0,
      lastActivityDateKey: null,
      todayCompleted: false,
      awardedMilestones: [],
      nextMilestone: STREAK_MILESTONES[0],
    };
  }

  private getStreakStartDateKey(streak: UserLearningStreak): string {
    return this.getLocalDateKey(
      this.addLocalDays(
        this.dateFromLocalDateKey(streak.lastActivityDateKey),
        -(streak.currentStreakDays - 1),
      ),
    );
  }

  private getLocalDateKey(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private dateFromLocalDateKey(dateKey: string): Date {
    const [year, month, day] = dateKey.split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  private addLocalDays(date: Date, days: number): Date {
    const copy = new Date(date);
    copy.setDate(copy.getDate() + days);
    return copy;
  }

  private assertObjectId(id: string, message: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(message);
    }
  }
}
