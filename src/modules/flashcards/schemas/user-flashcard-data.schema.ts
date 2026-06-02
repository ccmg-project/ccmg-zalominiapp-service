import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type UserFlashcardDataDocument = UserFlashcardData & Document;

@Schema({ timestamps: true })
export class UserFlashcardData {
  @Prop({
    type: Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true,
    index: true,
  })
  userId: Types.ObjectId;

  @Prop({
    type: Map,
    of: {
      isMarked: { type: Boolean, default: false },
      isCompleted: { type: Boolean, default: false },
    },
    default: {},
  })
  cardProgress: Map<string, { isMarked: boolean; isCompleted: boolean }>;

  @Prop({ type: [Types.ObjectId], ref: 'FlashcardSet', default: [] })
  savedSets: Types.ObjectId[];
}

export const UserFlashcardDataSchema =
  SchemaFactory.createForClass(UserFlashcardData);
