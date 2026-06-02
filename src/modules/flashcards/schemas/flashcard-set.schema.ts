import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type FlashcardSetDocument = FlashcardSet & Document;

export enum Difficulty {
  EASY = 'easy',
  MEDIUM = 'medium',
  HARD = 'hard',
}

@Schema({ timestamps: true })
export class FlashcardSet {
  @Prop({ required: true })
  title: string;

  @Prop({ default: '' })
  subtitle: string;

  @Prop({ type: String, enum: Difficulty, default: Difficulty.MEDIUM })
  difficulty: Difficulty;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  creatorId: Types.ObjectId;

  @Prop({ default: false })
  isPublic: boolean;
}

export const FlashcardSetSchema = SchemaFactory.createForClass(FlashcardSet);
