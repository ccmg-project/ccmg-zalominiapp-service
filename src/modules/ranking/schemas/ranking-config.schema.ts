import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import type {
  RankingPointRules,
  TierDefinition,
} from '../interfaces/ranking.interface';

export type RankingConfigDocument = RankingConfig & Document;

@Schema({ _id: false })
export class TierConfig implements TierDefinition {
  @Prop({ required: true, trim: true })
  code: string;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, min: 0 })
  threshold: number;

  @Prop({ required: true, min: 0 })
  order: number;
}

@Schema({
  timestamps: true,
  collection: 'ranking_configs',
})
export class RankingConfig {
  @Prop({ required: true, default: 'default', unique: true })
  key: string;

  @Prop({ type: [TierConfig], required: true, default: [] })
  tiers: TierConfig[];

  @Prop({ required: true, min: 0, default: 3000 })
  dailyPointCap: number;

  @Prop({ type: Object, required: true })
  pointRules: RankingPointRules;
}

export const RankingConfigSchema = SchemaFactory.createForClass(RankingConfig);
