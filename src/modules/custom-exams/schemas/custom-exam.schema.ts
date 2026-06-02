import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { ExamCategory, ExamStatus } from '../../exams/schemas/exam.schema';

export type CustomExamDocument = CustomExam & Document;

@Schema({ timestamps: true, collection: 'custom_exams' })
export class CustomExam {
  @Prop({ required: true })
  name: string;

  @Prop({
    type: String,
    enum: Object.values(ExamCategory),
    required: true,
    index: true,
  })
  category: ExamCategory;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;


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
  status: ExamStatus;
}

export const CustomExamSchema = SchemaFactory.createForClass(CustomExam);
