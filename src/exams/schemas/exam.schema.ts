import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export enum ExamCategory {
  CO_SO = 'CO_SO',
  CHUYEN_MON = 'CHUYEN_MON',
}

export enum ExamStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  OUTDATE = 'outDate',
}

export type ExamDocument = Exam & Document;

@Schema({ timestamps: true })
export class Exam {
  @Prop({ required: true })
  name: string;

  // Trường phân loại bộ đề
  @Prop({
    name: String,
    enum: Object.values(ExamCategory),
    required: true,
    index: true, // Đánh index để lọc cực nhanh
  })
  category: ExamCategory;

  @Prop({ type: Types.ObjectId, ref: 'Course', index: true })
  courseId: Types.ObjectId;

  @Prop({ required: true })
  time: number;

  @Prop({
    type: [
      {
        order: { type: Number, required: true },
        questionId: { type: Types.ObjectId, ref: 'Question', required: true },
      },
    ],
    required: true,
  })
  questions: { order: number; questionId: Types.ObjectId }[];

  @Prop({
    type: String,
    enum: Object.values(ExamStatus),
    default: ExamStatus.ACTIVE,
  })
  status: string;
}

export const ExamSchema = SchemaFactory.createForClass(Exam);
