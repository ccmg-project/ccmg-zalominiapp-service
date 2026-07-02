import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type UserLearningStreakDocument = UserLearningStreak & Document;

@Schema({
  timestamps: true,
  collection: 'user_learning_streaks',
})
export class UserLearningStreak {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, unique: true })
  userId: Types.ObjectId;

  @Prop({ required: true, min: 0, default: 0 })
  currentStreakDays: number;

  @Prop({ required: true, min: 0, default: 0 })
  longestStreakDays: number;

  @Prop({ required: true, trim: true })
  lastActivityDateKey: string;

  @Prop({ type: [Number], default: [] })
  awardedMilestones: number[];

  createdAt: Date;
  updatedAt: Date;
}

export const UserLearningStreakSchema =
  SchemaFactory.createForClass(UserLearningStreak);
