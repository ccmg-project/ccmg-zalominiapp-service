import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { RankingEventType } from '../interfaces/ranking.interface';
import { UserLearningStreakRepository } from '../repositories/user-learning-streak.repository';
import { UserLearningStreak } from '../schemas/user-learning-streak.schema';
import { RankingService } from './ranking.service';
import { LearningStreakService } from './learning-streak.service';

class InMemoryStreakRepository
  implements
    Pick<
      UserLearningStreakRepository,
      'findByUserId' | 'create' | 'updateByUserId' | 'setAwardedMilestones'
    >
{
  private streak: UserLearningStreak | null = null;

  async findByUserId(): Promise<UserLearningStreak | null> {
    return this.streak ? { ...this.streak } : null;
  }

  async create(input: {
    userId: Types.ObjectId;
    currentStreakDays: number;
    longestStreakDays: number;
    lastActivityDateKey: string;
    awardedMilestones: number[];
  }): Promise<UserLearningStreak> {
    this.streak = { ...input } as UserLearningStreak;
    return { ...this.streak };
  }

  async updateByUserId(
    userId: Types.ObjectId,
    update: {
      currentStreakDays: number;
      longestStreakDays: number;
      lastActivityDateKey: string;
      awardedMilestones: number[];
    },
  ): Promise<UserLearningStreak> {
    this.streak = { userId, ...update } as UserLearningStreak;
    return { ...this.streak };
  }

  async setAwardedMilestones(
    userId: Types.ObjectId,
    awardedMilestones: number[],
  ): Promise<UserLearningStreak> {
    this.streak = {
      ...this.streak,
      userId,
      awardedMilestones,
    } as UserLearningStreak;
    return { ...this.streak };
  }

  setStreak(streak: UserLearningStreak): void {
    this.streak = { ...streak };
  }
}

describe('LearningStreakService', () => {
  let repository: InMemoryStreakRepository;
  let rankingService: { awardPoints: jest.Mock };
  let service: LearningStreakService;
  let userId: string;

  beforeEach(() => {
    repository = new InMemoryStreakRepository();
    rankingService = { awardPoints: jest.fn().mockResolvedValue(undefined) };
    service = new LearningStreakService(
      repository as unknown as UserLearningStreakRepository,
      rankingService as unknown as RankingService,
    );
    userId = new Types.ObjectId().toString();
  });

  it('creates a 1-day streak on first login', async () => {
    const result = await service.recordDailyLogin(
      userId,
      new Date(2026, 6, 1, 12),
    );

    expect(result).toMatchObject({
      currentStreakDays: 1,
      longestStreakDays: 1,
      lastActivityDateKey: '2026-07-01',
      awardedMilestones: [],
      nextMilestone: 3,
    });
    expect(rankingService.awardPoints).not.toHaveBeenCalled();
  });

  it('does not increment when login happens again on the same day', async () => {
    await service.recordDailyLogin(userId, new Date(2026, 6, 1, 9));
    const result = await service.recordDailyLogin(
      userId,
      new Date(2026, 6, 1, 18),
    );

    expect(result.currentStreakDays).toBe(1);
    expect(result.longestStreakDays).toBe(1);
    expect(rankingService.awardPoints).not.toHaveBeenCalled();
  });

  it('returns an empty overview when the user has no streak yet', async () => {
    const result = await service.getOverview(
      userId,
      new Date(2026, 6, 1, 9),
    );

    expect(result).toEqual({
      currentStreakDays: 0,
      longestStreakDays: 0,
      lastActivityDateKey: null,
      todayCompleted: false,
      awardedMilestones: [],
      nextMilestone: 3,
    });
  });

  it('reads streak overview without mutating activity', async () => {
    await service.recordDailyLogin(userId, new Date(2026, 6, 1, 9));

    const result = await service.getOverview(
      userId,
      new Date(2026, 6, 1, 18),
    );

    expect(result).toMatchObject({
      currentStreakDays: 1,
      longestStreakDays: 1,
      lastActivityDateKey: '2026-07-01',
      todayCompleted: true,
    });
    expect(rankingService.awardPoints).not.toHaveBeenCalled();
  });

  it('returns zero current streak when the stored activity is stale', async () => {
    await service.recordDailyLogin(userId, new Date(2026, 6, 1, 9));

    const result = await service.getOverview(
      userId,
      new Date(2026, 6, 4, 9),
    );

    expect(result).toMatchObject({
      currentStreakDays: 0,
      longestStreakDays: 1,
      lastActivityDateKey: '2026-07-01',
      todayCompleted: false,
      nextMilestone: 3,
    });
  });

  it('increments streak on the next day', async () => {
    await service.recordDailyLogin(userId, new Date(2026, 6, 1, 9));
    const result = await service.recordDailyLogin(
      userId,
      new Date(2026, 6, 2, 9),
    );

    expect(result.currentStreakDays).toBe(2);
    expect(result.longestStreakDays).toBe(2);
    expect(result.lastActivityDateKey).toBe('2026-07-02');
  });

  it('resets streak after a missed day', async () => {
    await service.recordDailyLogin(userId, new Date(2026, 6, 1, 9));
    await service.recordDailyLogin(userId, new Date(2026, 6, 2, 9));
    const result = await service.recordDailyLogin(
      userId,
      new Date(2026, 6, 4, 9),
    );

    expect(result.currentStreakDays).toBe(1);
    expect(result.longestStreakDays).toBe(2);
    expect(result.awardedMilestones).toEqual([]);
  });

  it('awards milestone points when reaching 3 days', async () => {
    await service.recordDailyLogin(userId, new Date(2026, 6, 1, 9));
    await service.recordDailyLogin(userId, new Date(2026, 6, 2, 9));
    const result = await service.recordDailyLogin(
      userId,
      new Date(2026, 6, 3, 9),
    );

    expect(result.awardedMilestones).toEqual([3]);
    expect(rankingService.awardPoints).toHaveBeenCalledWith({
      userId,
      eventType: RankingEventType.LEARNING_STREAK,
      sourceId: '2026-07-03',
      idempotencyKey: `learning_streak:${userId}:3:2026-07-01`,
      metadata: { streakDays: 3 },
    });
  });

  it('awards 3, 7, 15, and 30 day milestones across a 30-day streak', async () => {
    const start = new Date(2026, 6, 1, 9);

    for (let index = 0; index < 30; index += 1) {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      await service.recordDailyLogin(userId, date);
    }

    expect(rankingService.awardPoints).toHaveBeenCalledTimes(4);
    expect(rankingService.awardPoints).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        eventType: RankingEventType.LEARNING_STREAK,
        sourceId: '2026-07-03',
        idempotencyKey: `learning_streak:${userId}:3:2026-07-01`,
        metadata: { streakDays: 3 },
      }),
    );
    expect(rankingService.awardPoints).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        sourceId: '2026-07-07',
        idempotencyKey: `learning_streak:${userId}:7:2026-07-01`,
        metadata: { streakDays: 7 },
      }),
    );
    expect(rankingService.awardPoints).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        sourceId: '2026-07-15',
        idempotencyKey: `learning_streak:${userId}:15:2026-07-01`,
        metadata: { streakDays: 15 },
      }),
    );
    expect(rankingService.awardPoints).toHaveBeenNthCalledWith(
      4,
      expect.objectContaining({
        sourceId: '2026-07-30',
        idempotencyKey: `learning_streak:${userId}:30:2026-07-01`,
        metadata: { streakDays: 30 },
      }),
    );
  });

  it('does not award the same milestone twice in one streak', async () => {
    await service.recordDailyLogin(userId, new Date(2026, 6, 1, 9));
    await service.recordDailyLogin(userId, new Date(2026, 6, 2, 9));
    await service.recordDailyLogin(userId, new Date(2026, 6, 3, 9));
    await service.recordDailyLogin(userId, new Date(2026, 6, 3, 18));

    expect(rankingService.awardPoints).toHaveBeenCalledTimes(1);
  });

  it('allows the same milestone again after the streak resets', async () => {
    await service.recordDailyLogin(userId, new Date(2026, 6, 1, 9));
    await service.recordDailyLogin(userId, new Date(2026, 6, 2, 9));
    await service.recordDailyLogin(userId, new Date(2026, 6, 3, 9));
    await service.recordDailyLogin(userId, new Date(2026, 6, 5, 9));
    await service.recordDailyLogin(userId, new Date(2026, 6, 6, 9));
    await service.recordDailyLogin(userId, new Date(2026, 6, 7, 9));

    expect(rankingService.awardPoints).toHaveBeenCalledTimes(2);
    expect(rankingService.awardPoints).toHaveBeenLastCalledWith({
      userId,
      eventType: RankingEventType.LEARNING_STREAK,
      sourceId: '2026-07-07',
      idempotencyKey: `learning_streak:${userId}:3:2026-07-05`,
      metadata: { streakDays: 3 },
    });
  });

  it('rejects invalid user ids', async () => {
    await expect(service.recordDailyLogin('bad-id')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
