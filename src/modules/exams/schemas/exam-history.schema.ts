import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type ExamHistoryDocument = ExamHistory & Document;

export enum ExamHistoryStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  OUTDATE = 'outDate',
}

export enum ExamHistoryType {
  STANDARD = 'standard',
  CUSTOM = 'custom',
}

@Schema({ _id: false })
export class OptionSnapshot {
  @Prop({ required: true })
  key: string;

  @Prop({ required: true })
  text: string;

  @Prop({ required: true })
  isCorrect: boolean;

  @Prop({ required: false })
  audioKey?: string;
}

@Schema({ _id: false })
export class QuestionSnapshot {
  @Prop({ required: true })
  content: string;

  @Prop({ required: false })
  audioKey?: string;

  @Prop({ type: [OptionSnapshot], required: true })
  options: OptionSnapshot[];

  @Prop()
  explanation?: string;
}

@Schema() // Cho phép tạo _id cho từng câu trả lời để dễ quản lý trong code
class AnswerHistory {
  @Prop({ type: Types.ObjectId, ref: 'Question', required: true })
  questionId: Types.ObjectId;

  @Prop({ required: false, default: '' })
  chosenOption: string;

  @Prop({ required: true })
  isCorrect: boolean;

  @Prop({ type: [String], required: true })
  displayOrder: string[];

  @Prop({ type: QuestionSnapshot, required: true })
  questionSnapshot: QuestionSnapshot;

  @Prop({
    type: String,
    enum: Object.values(ExamHistoryStatus),
    default: ExamHistoryStatus.ACTIVE,
  })
  questionStatus: string;
}

@Schema({ timestamps: true })
export class ExamHistory {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Exam', required: true, index: true })
  examId: Types.ObjectId;

  @Prop({ required: false })
  examName?: string;

  @Prop({
    type: String,
    enum: Object.values(ExamHistoryType),
    default: ExamHistoryType.STANDARD,
  })
  examType: ExamHistoryType;

  @Prop({
    type: String,
    enum: Object.values(ExamHistoryType),
    default: ExamHistoryType.STANDARD,
  })
  type: ExamHistoryType;

  @Prop({ required: false })
  category?: string;

  @Prop({ required: true })
  score: number;

  @Prop({ required: true })
  totalQuestions: number;

  @Prop({ required: true })
  correctQuestions: number;

  @Prop({ required: true, default: false })
  isPassed: boolean;

  @Prop({ type: [AnswerHistory], required: true, default: [] })
  answers: AnswerHistory[];

  @Prop({ required: true, type: Date })
  startedAt: Date;

  @Prop({ required: true, type: Date })
  submittedAt: Date;

  @Prop({ required: true })
  timeTakenSeconds: number;

  @Prop({
    type: [{ type: Types.ObjectId, ref: 'Question' }],
    required: true,
    default: [],
  })
  questionOrder: Types.ObjectId[];

  @Prop({
    type: String,
    enum: Object.values(ExamHistoryStatus),
    default: ExamHistoryStatus.ACTIVE,
  })
  examStatus: string;
}

export const ExamHistorySchema = SchemaFactory.createForClass(ExamHistory);
// Đánh index để truy vấn nhanh
ExamHistorySchema.index({ userId: 1, submittedAt: -1 });
ExamHistorySchema.index({ examId: 1, userId: 1 });
// Audio snapshot cần index riêng để cleanup S3 chỉ lookup theo key đang định xóa.
ExamHistorySchema.index({ 'answers.questionSnapshot.audioKey': 1 });
ExamHistorySchema.index({ 'answers.questionSnapshot.options.audioKey': 1 });
