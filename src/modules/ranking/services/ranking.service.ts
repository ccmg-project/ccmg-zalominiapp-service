import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, Types } from 'mongoose';
import {
  AwardPointInput,
  AwardPointResult,
  RankingEventType,
  RankingPointRules,
  TierDefinition,
} from '../interfaces/ranking.interface';
import { RankingTransactionListResult } from '../interfaces/ranking-transaction-list-result.interface';
import { PointTransactionRepository } from '../repositories/point-transaction.repository';
import { UserRankingProfileRepository } from '../repositories/user-ranking-profile.repository';
import { PointTransaction } from '../schemas/point-transaction.schema';
import { UserRankingProfile } from '../schemas/user-ranking-profile.schema';
import { RankingConfigService } from './ranking-config.service';

@Injectable()
export class RankingService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly profileRepository: UserRankingProfileRepository,
    private readonly transactionRepository: PointTransactionRepository,
    private readonly rankingConfigService: RankingConfigService,
  ) {}

  async awardPoints(input: AwardPointInput): Promise<AwardPointResult> {
    this.assertObjectId(input.userId, 'Invalid userId.');
    if (!input.sourceId?.trim()) {
      throw new BadRequestException('sourceId is required.');
    }

    const config = await this.rankingConfigService.getConfig();
    const requestedPoints = this.calculateRequestedPoints(
      input,
      config.pointRules,
    );
    const idempotencyKey =
      input.idempotencyKey ??
      `${input.eventType}:${input.userId}:${input.sourceId}`;
    const occurredAt = input.occurredAt ?? new Date();
    const userObjectId = new Types.ObjectId(input.userId);

    const existing =
      await this.transactionRepository.findByIdempotencyKey(idempotencyKey);
    if (existing) {
      return this.buildDuplicateResult(input.userId, existing, config.tiers);
    }

    const session = await this.connection.startSession();
    try {
      let result: AwardPointResult | undefined;
      await session.withTransaction(async () => {
        const duplicate = await this.transactionRepository.findByIdempotencyKey(
          idempotencyKey,
          session,
        );
        if (duplicate) {
          result = await this.buildDuplicateResult(
            input.userId,
            duplicate,
            config.tiers,
          );
          return;
        }

        const currentProfile = await this.profileRepository.getOrCreate(
          userObjectId,
          config.tiers[0],
          occurredAt,
          session,
        );
        const isDailyCapExempt = this.isDailyCapExemptEvent(input.eventType);
        const dailyAwarded = isDailyCapExempt
          ? 0
          : await this.transactionRepository.getDailyAwardedPoints(
              userObjectId,
              occurredAt,
              session,
            );
        const remainingDailyPoints = isDailyCapExempt
          ? requestedPoints
          : Math.max(config.dailyPointCap - dailyAwarded, 0);
        const awardedPoints = isDailyCapExempt
          ? requestedPoints
          : Math.min(requestedPoints, remainingDailyPoints);
        const dailyCapApplied =
          !isDailyCapExempt && awardedPoints < requestedPoints;
        const newTotalPoints = currentProfile.totalPoints + awardedPoints;
        const previousTier = this.toTier(currentProfile);
        const nextTier = this.rankingConfigService.resolveTier(
          newTotalPoints,
          config.tiers,
        );
        const tierChanged = currentProfile.tierCode !== nextTier.code;

        await this.transactionRepository.create(
          {
            userId: userObjectId,
            eventType: input.eventType,
            sourceId: input.sourceId,
            idempotencyKey,
            requestedPoints,
            awardedPoints,
            dailyCapApplied,
            metadata: input.metadata ?? {},
            occurredAt,
          },
          session,
        );

        await this.profileRepository.updateProfile(
          userObjectId,
          {
            totalPoints: newTotalPoints,
            tierCode: nextTier.code,
            tierName: nextTier.name,
            tierOrder: nextTier.order,
            tierReachedAt: tierChanged
              ? occurredAt
              : currentProfile.tierReachedAt,
            lastPointEarnedAt:
              awardedPoints > 0 ? occurredAt : currentProfile.lastPointEarnedAt,
          },
          session,
        );

        result = {
          requestedPoints,
          awardedPoints,
          totalPoints: newTotalPoints,
          tier: nextTier,
          previousTier,
          tierChanged,
          dailyCapReached: remainingDailyPoints - awardedPoints <= 0,
          dailyCapApplied,
        };
      });

      return result!;
    } catch (error) {
      if (this.isDuplicateKeyError(error)) {
        const duplicate =
          await this.transactionRepository.findByIdempotencyKey(idempotencyKey);
        if (duplicate) {
          return this.buildDuplicateResult(
            input.userId,
            duplicate,
            config.tiers,
          );
        }
      }
      throw error;
    } finally {
      await session.endSession();
    }
  }

  async getOrCreateUserProfile(userId: string): Promise<UserRankingProfile> {
    this.assertObjectId(userId, 'Invalid userId.');
    const config = await this.rankingConfigService.getConfig();
    const now = new Date();

    return this.profileRepository.getOrCreate(
      new Types.ObjectId(userId),
      config.tiers[0],
      now,
    );
  }

  async listTransactions(
    userId: string,
    page = 1,
    limit = 20,
  ): Promise<RankingTransactionListResult> {
    this.assertObjectId(userId, 'Invalid userId.');
    const result = await this.transactionRepository.paginateByUser(
      new Types.ObjectId(userId),
      page,
      limit,
    );

    return {
      data: result.data.map((item) => ({
        id: item._id.toString(),
        eventType: item.eventType,
        sourceId: item.sourceId,
        requestedPoints: item.requestedPoints,
        awardedPoints: item.awardedPoints,
        dailyCapApplied: item.dailyCapApplied,
        metadata: item.metadata,
        createdAt: item.createdAt,
      })),
      meta: result.meta,
    };
  }

  private async buildDuplicateResult(
    userId: string,
    transaction: Pick<
      PointTransaction,
      'requestedPoints' | 'awardedPoints' | 'dailyCapApplied'
    >,
    tiers: TierDefinition[],
  ): Promise<AwardPointResult> {
    const profile = await this.getOrCreateUserProfile(userId);
    const tier = this.rankingConfigService.resolveTier(
      profile.totalPoints,
      tiers,
    );

    return {
      requestedPoints: transaction.requestedPoints,
      awardedPoints: 0,
      totalPoints: profile.totalPoints,
      tier,
      tierChanged: false,
      dailyCapReached: transaction.dailyCapApplied,
      dailyCapApplied: transaction.dailyCapApplied,
    };
  }

  private calculateRequestedPoints(
    input: AwardPointInput,
    rules: RankingPointRules,
  ): number {
    const metadata = input.metadata ?? {};
    switch (input.eventType) {
      case RankingEventType.DAILY_LOGIN:
        return rules.dailyLogin;
      case RankingEventType.VIDEO_LESSON_COMPLETE:
        return rules.videoLessonComplete;
      case RankingEventType.INTERACTIVE_LESSON_COMPLETE:
        return rules.interactiveLessonComplete;
      case RankingEventType.CORRECT_QUESTION:
        return (
          rules.correctQuestion *
          this.numberFromMetadata(metadata, 'correctCount', 1)
        );
      case RankingEventType.PRACTICE_COMPLETE:
        return this.numberFromMetadata(metadata, 'points', 0);
      case RankingEventType.MOCK_EXAM_SUBMIT:
        return this.calculateMockExamPoints(metadata, rules);
      case RankingEventType.MINI_GAME_COMPLETE:
        return (
          rules.miniGameComplete +
          (metadata.isFirstCompletion === true
            ? rules.miniGameFirstCompletionBonus
            : 0) +
          (metadata.isPerfect === true ? rules.miniGamePerfectBonus : 0)
        );
      case RankingEventType.DAILY_MISSION_COMPLETE:
      case RankingEventType.WEEKLY_MISSION_COMPLETE:
        return this.numberFromMetadata(metadata, 'points', 0);
      case RankingEventType.LEARNING_STREAK:
        return (
          rules.learningStreak?.[
            String(this.numberFromMetadata(metadata, 'streakDays', 0))
          ] ?? 0
        );
      default:
        return this.numberFromMetadata(metadata, 'points', 0);
    }
  }

  private calculateMockExamPoints(
    metadata: Record<string, unknown>,
    rules: RankingPointRules,
  ): number {
    const score = this.numberFromMetadata(metadata, 'score', 0);
    const matchedMilestone = Object.keys(rules.mockExamMilestones)
      .map((threshold) => Number(threshold))
      .filter((threshold) => Number.isFinite(threshold) && score >= threshold)
      .sort((a, b) => b - a)[0];

    return matchedMilestone === undefined
      ? 0
      : (rules.mockExamMilestones[String(matchedMilestone)] ?? 0);
  }

  private numberFromMetadata(
    metadata: Record<string, unknown>,
    key: string,
    fallback: number,
  ): number {
    const value = Number(metadata[key]);
    return Number.isFinite(value) && value >= 0 ? Math.trunc(value) : fallback;
  }

  private toTier(profile: UserRankingProfile): TierDefinition {
    return {
      code: profile.tierCode,
      name: profile.tierName,
      threshold: 0,
      order: profile.tierOrder,
    };
  }

  private assertObjectId(id: string, message: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(message);
    }
  }

  private isDailyCapExemptEvent(eventType: RankingEventType | string): boolean {
    return eventType === RankingEventType.LEARNING_STREAK;
  }

  private isDuplicateKeyError(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code?: number }).code === 11000
      : false;
  }
}
