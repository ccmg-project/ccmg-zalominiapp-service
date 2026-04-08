import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type UserCardProgressDocument = UserCardProgress & Document;

@Schema({ timestamps: true })
export class UserCardProgress {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Flashcard', required: true, index: true })
  cardId: Types.ObjectId;

  @Prop({ default: false })
  isMarked: boolean;

  @Prop({ default: false })
  isCompleted: boolean;
}

export const UserCardProgressSchema =
  SchemaFactory.createForClass(UserCardProgress);

UserCardProgressSchema.index({ userId: 1, cardId: 1 }, { unique: true });
