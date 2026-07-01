import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { QuestionSnapshot } from 'src/modules/exams/schemas/exam-history.schema';

export type WrongQuestionDocument = WrongQuestion & Document;

export enum WrongQuestionStatus {
  PENDING = 'PENDING',
  SOLVED = 'SOLVED',
}

@Schema({ timestamps: true, collection: 'wrong_questions' })
export class WrongQuestion {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Question', required: true, index: true })
  questionId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Exam', required: false })
  originalExamId?: Types.ObjectId;

  @Prop({ default: 0 })
  attempts: number;

  @Prop({
    type: String,
    enum: Object.values(WrongQuestionStatus),
    default: WrongQuestionStatus.PENDING,
    index: true,
  })
  status: WrongQuestionStatus;

  @Prop({ type: QuestionSnapshot })
  questionSnapshot?: QuestionSnapshot;
}

export const WrongQuestionSchema = SchemaFactory.createForClass(WrongQuestion);

// Đảm bảo mỗi user chỉ lưu 1 bản ghi cho 1 câu hỏi bị sai
WrongQuestionSchema.index({ userId: 1, questionId: 1 }, { unique: true });
