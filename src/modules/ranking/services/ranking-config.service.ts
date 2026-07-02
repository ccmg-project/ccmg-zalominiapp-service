import { Injectable } from '@nestjs/common';
import { RankingConfigRepositoryUpdate } from '../interfaces/ranking-repository.interface';
import {
  RankingPointRules,
  TierDefinition,
} from '../interfaces/ranking.interface';
import { RankingConfigRepository } from '../repositories/ranking-config.repository';
import { RankingConfig } from '../schemas/ranking-config.schema';
import {
  DEFAULT_DAILY_POINT_CAP,
  DEFAULT_POINT_RULES,
  DEFAULT_TIER_DEFINITIONS,
} from './ranking-defaults';

export interface RankingConfigValue {
  tiers: TierDefinition[];
  dailyPointCap: number;
  pointRules: RankingPointRules;
}

export interface RankingConfigUpdate {
  tiers?: TierDefinition[];
  dailyPointCap?: number;
  pointRules?: Partial<RankingPointRules>;
}

@Injectable()
export class RankingConfigService {
  private readonly configKey = 'default';

  constructor(
    private readonly rankingConfigRepository: RankingConfigRepository,
  ) {}

  async getConfig(): Promise<RankingConfigValue> {
    const config = await this.rankingConfigRepository.getOrCreateDefault(
      this.buildDefaultConfig(),
    );
    return this.normalizeConfig(config);
  }

  async updateConfig(update: RankingConfigUpdate) {
    const payload: RankingConfigRepositoryUpdate = {};
    if (update.tiers) {
      payload.tiers = this.sortTiers(update.tiers);
    }
    if (update.dailyPointCap !== undefined) {
      payload.dailyPointCap = this.toNonNegativeInteger(
        update.dailyPointCap,
        DEFAULT_DAILY_POINT_CAP,
      );
    }
    if (update.pointRules) {
      payload.pointRules = this.normalizePointRules(update.pointRules);
    }

    const config = await this.rankingConfigRepository.updateDefault(
      this.configKey,
      payload,
      this.buildDefaultConfig(),
    );

    return this.normalizeConfig(config);
  }

  resolveTier(totalPoints: number, tiers: TierDefinition[]): TierDefinition {
    const sorted = this.sortTiers(tiers);
    return sorted.reduce((current, tier) => {
      return totalPoints >= tier.threshold ? tier : current;
    }, sorted[0]);
  }

  getNextTier(currentTier: TierDefinition, tiers: TierDefinition[]) {
    return this.sortTiers(tiers).find((tier) => tier.order > currentTier.order);
  }

  private normalizeConfig(config: RankingConfig): RankingConfigValue {
    return {
      tiers: this.sortTiers(
        config.tiers?.length ? config.tiers : DEFAULT_TIER_DEFINITIONS,
      ),
      dailyPointCap:
        config.dailyPointCap === undefined
          ? DEFAULT_DAILY_POINT_CAP
          : this.toNonNegativeInteger(
              config.dailyPointCap,
              DEFAULT_DAILY_POINT_CAP,
            ),
      pointRules: this.normalizePointRules(config.pointRules),
    };
  }

  private normalizePointRules(
    pointRules?: Partial<RankingPointRules> | null,
  ): RankingPointRules {
    const learningStreak = {
      ...DEFAULT_POINT_RULES.learningStreak,
      ...(pointRules?.learningStreak ?? {}),
    };

    return {
      dailyLogin: this.toNonNegativeInteger(
        pointRules?.dailyLogin,
        DEFAULT_POINT_RULES.dailyLogin,
      ),
      videoLessonComplete: this.toNonNegativeInteger(
        pointRules?.videoLessonComplete,
        DEFAULT_POINT_RULES.videoLessonComplete,
      ),
      interactiveLessonComplete: this.toNonNegativeInteger(
        pointRules?.interactiveLessonComplete,
        DEFAULT_POINT_RULES.interactiveLessonComplete,
      ),
      correctQuestion: this.toNonNegativeInteger(
        pointRules?.correctQuestion,
        DEFAULT_POINT_RULES.correctQuestion,
      ),
      practiceComplete: this.toNonNegativeInteger(
        pointRules?.practiceComplete,
        DEFAULT_POINT_RULES.practiceComplete,
      ),
      practiceScore90Bonus: this.toNonNegativeInteger(
        pointRules?.practiceScore90Bonus,
        DEFAULT_POINT_RULES.practiceScore90Bonus,
      ),
      practiceScore100Bonus: this.toNonNegativeInteger(
        pointRules?.practiceScore100Bonus,
        DEFAULT_POINT_RULES.practiceScore100Bonus,
      ),
      mockExamSubmit: this.toNonNegativeInteger(
        pointRules?.mockExamSubmit,
        DEFAULT_POINT_RULES.mockExamSubmit,
      ),
      mockExamPassedBonus: this.toNonNegativeInteger(
        pointRules?.mockExamPassedBonus,
        DEFAULT_POINT_RULES.mockExamPassedBonus,
      ),
      miniGameComplete: this.toNonNegativeInteger(
        pointRules?.miniGameComplete,
        DEFAULT_POINT_RULES.miniGameComplete,
      ),
      miniGameFirstCompletionBonus: this.toNonNegativeInteger(
        pointRules?.miniGameFirstCompletionBonus,
        DEFAULT_POINT_RULES.miniGameFirstCompletionBonus,
      ),
      miniGamePerfectBonus: this.toNonNegativeInteger(
        pointRules?.miniGamePerfectBonus,
        DEFAULT_POINT_RULES.miniGamePerfectBonus,
      ),
      dailyMissionComplete: this.toNonNegativeInteger(
        pointRules?.dailyMissionComplete,
        DEFAULT_POINT_RULES.dailyMissionComplete,
      ),
      weeklyMissionComplete: this.toNonNegativeInteger(
        pointRules?.weeklyMissionComplete,
        DEFAULT_POINT_RULES.weeklyMissionComplete,
      ),
      learningStreak: Object.fromEntries(
        Object.entries(learningStreak).map(([days, points]) => [
          days,
          this.toNonNegativeInteger(
            points,
            DEFAULT_POINT_RULES.learningStreak[days] ?? 0,
          ),
        ]),
      ),
    };
  }

  private sortTiers(tiers: TierDefinition[]): TierDefinition[] {
    return [...tiers].sort((a, b) => a.order - b.order);
  }

  private toNonNegativeInteger(value: unknown, fallback: number): number {
    const numericValue = Number(value);
    return Number.isFinite(numericValue) && numericValue >= 0
      ? Math.trunc(numericValue)
      : fallback;
  }

  private buildDefaultConfig() {
    return {
      key: this.configKey,
      tiers: DEFAULT_TIER_DEFINITIONS,
      dailyPointCap: DEFAULT_DAILY_POINT_CAP,
      pointRules: DEFAULT_POINT_RULES,
    };
  }
}
