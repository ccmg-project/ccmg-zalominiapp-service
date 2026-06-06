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
}

@Schema({ timestamps: true })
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

  @Prop({ type: [String], default: [] })
  keywords: string[];

  @Prop({ type: [Annotation], default: [] })
  annotations: Annotation[];

  @Prop({ default: false })
  isVerified: boolean;

  @Prop({ default: false })
  isLawUpdating: boolean;

  @Prop({ default: false })
  isDeleted: boolean;

  @Prop({ type: Date, default: null })
  deletedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export const EssaySchema = SchemaFactory.createForClass(Essay);

// Full-text search index
EssaySchema.index({ content: 'text', keywords: 'text' });
