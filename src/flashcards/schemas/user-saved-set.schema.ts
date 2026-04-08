import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type UserSavedSetDocument = UserSavedSet & Document;

@Schema({ timestamps: true })
export class UserSavedSet {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: 'FlashcardSet',
    required: true,
    index: true,
  })
  setId: Types.ObjectId;
}

export const UserSavedSetSchema = SchemaFactory.createForClass(UserSavedSet);

UserSavedSetSchema.index({ userId: 1, setId: 1 }, { unique: true });
