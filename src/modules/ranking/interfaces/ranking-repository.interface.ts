import { Types } from 'mongoose';
import { RankingPointRules, TierDefinition } from './ranking.interface';

export interface RankingConfigRepositoryUpdate {
  tiers?: TierDefinition[];
  dailyPointCap?: number;
  pointRules?: RankingPointRules;
}

export interface RankingProfileUpdate {
  totalPoints: number;
  tierCode: string;
  tierName: string;
  tierOrder: number;
  tierReachedAt: Date;
  lastPointEarnedAt: Date;
}

export interface CreatePointTransactionInput {
  userId: Types.ObjectId;
  eventType: string;
  sourceId: string;
  idempotencyKey: string;
  requestedPoints: number;
  awardedPoints: number;
  dailyCapApplied: boolean;
  metadata: Record<string, unknown>;
  occurredAt: Date;
}

export interface RankedProfileRow {
  userId: Types.ObjectId;
  totalPoints: number;
  tierCode: string;
  tierName: string;
  tierOrder: number;
  tierReachedAt: Date;
  lastPointEarnedAt: Date;
  userCreatedAt?: Date;
  avatar?: string;
  displayName?: string;
}
