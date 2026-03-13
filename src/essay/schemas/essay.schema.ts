import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { ExamCategory } from '../../exams/schemas/exam.schema';

export type EssayDocument = Essay & Document;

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

  @Prop({ default: false })
  isVerified: boolean;

  @Prop({ default: false })
  isLawUpdating: boolean;
}

export const EssaySchema = SchemaFactory.createForClass(Essay);

// Index for search
EssaySchema.index({ content: 'text', keywords: 'text' });
