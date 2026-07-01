import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { ExamCategory } from '../../exams/schemas/exam.schema';

export type EssayDocument = Essay & Document;

@Schema({ _id: false })
class Annotation {
  @Prop({ required: true })
  term: string;

  @Prop({ required: true })
  dictionaryId: string;

  @Prop({ required: true })
  startIndex: number;

  @Prop({ required: true })
  endIndex: number;

  @Prop({ default: 'content' })
  field: string;

  @Prop({ type: Number, default: null })
  optionIndex?: number | null;
}

@Schema({ _id: false })
class EssayLastEditedBy {
  @Prop({ default: '' })
  id: string;

  @Prop({ default: '' })
  username: string;

  @Prop({ default: '' })
  displayName: string;
}

@Schema({ timestamps: true, collection: 'essays' })
export class Essay {
  @Prop({ required: true })
  content: string;

  @Prop()
  tag: string;

  @Prop({
    type: String,
    enum: Object.values(ExamCategory),
    required: true,
    index: true,
  })
  category: ExamCategory;

  @Prop({ type: Number, default: null, min: 1, max: 14, index: true })
  topicNumber: number | null;

  @Prop({ type: [String], default: [] })
  keywords: string[];

  @Prop({ type: [Annotation], default: [] })
  annotations: Annotation[];

  @Prop({ default: false })
  isVerified: boolean;

  @Prop({ default: false })
  isLawUpdating: boolean;

  @Prop({ default: false })
  isPriority: boolean;

  @Prop({ type: EssayLastEditedBy, default: null })
  lastEditedBy: EssayLastEditedBy | null;

  @Prop({ default: false })
  isDeleted: boolean;

  @Prop({ type: Date, default: null })
  deletedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export const EssaySchema = SchemaFactory.createForClass(Essay);

// Tạo text index để tìm kiếm nhanh theo nội dung và từ khóa.
EssaySchema.index({ content: 'text', keywords: 'text' });
