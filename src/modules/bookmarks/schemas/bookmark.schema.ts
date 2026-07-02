import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type BookmarkDocument = Bookmark & Document;

@Schema({ timestamps: true, collection: 'bookmarks' })
export class Bookmark {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Question', required: true, index: true })
  questionId: Types.ObjectId;
}

export const BookmarkSchema = SchemaFactory.createForClass(Bookmark);

// Compound unique index: mỗi user chỉ bookmark 1 câu hỏi 1 lần
BookmarkSchema.index({ userId: 1, questionId: 1 }, { unique: true });
