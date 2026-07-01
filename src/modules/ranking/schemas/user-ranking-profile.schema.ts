import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type UserRankingProfileDocument = UserRankingProfile & Document;

@Schema({
  timestamps: true,
  collection: 'user_ranking_profiles',
})
export class UserRankingProfile {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, unique: true })
  userId: Types.ObjectId;

  @Prop({ required: true, min: 0, default: 0 })
  totalPoints: number;

  @Prop({ required: true, trim: true })
  tierCode: string;

  @Prop({ required: true, trim: true })
  tierName: string;

  @Prop({ required: true, min: 0 })
  tierOrder: number;

  @Prop({ required: true })
  tierReachedAt: Date;

  @Prop({ required: true })
  lastPointEarnedAt: Date;
}

export const UserRankingProfileSchema =
  SchemaFactory.createForClass(UserRankingProfile);

UserRankingProfileSchema.index({
  tierOrder: -1,
  totalPoints: -1,
  tierReachedAt: 1,
  lastPointEarnedAt: 1,
});
