import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { ExamCategory, ExamStatus } from '../../exams/schemas/exam.schema';

export type CustomExamDocument = CustomExam & Document;

@Schema({ timestamps: true, collection: 'custom_exams' })
export class CustomExam {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  name: string;

  @Prop({
    type: String,
    enum: Object.values(ExamCategory),
    required: true,
  })
  category: ExamCategory;

  @Prop({ required: true })
  time: number;

  @Prop({
    type: String,
    enum: Object.values(ExamStatus),
    default: ExamStatus.ACTIVE,
  })
  status: ExamStatus;

  @Prop({
    type: [{ type: Types.ObjectId, ref: 'Question' }],
    required: true,
    default: [],
  })
  questionOrder: Types.ObjectId[];
}

export const CustomExamSchema = SchemaFactory.createForClass(CustomExam);
CustomExamSchema.index({ userId: 1, category: 1 }, { unique: true });
