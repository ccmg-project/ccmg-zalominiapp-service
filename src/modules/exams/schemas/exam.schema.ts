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

@Schema({ _id: false })
export class ExamQuestion {
  @Prop({ required: true })
  order: number;

  @Prop({ type: Types.ObjectId, ref: 'Question', required: true })
  questionId: Types.ObjectId;
}

@Schema({
  timestamps: true,
  collection: 'exams',
  toJSON: { virtuals: true },
  toObject: { virtuals: true },
})
export class Exam {
  @Prop({ required: true, trim: true })
  name: string;

  /**
   * Nhóm nghiệp vụ của bộ đề, hiện chỉ phục vụ luồng đề trắc nghiệm.
   */
  @Prop({
    type: String,
    enum: Object.values(ExamCategory),
    required: true,
    index: true,
  })
  category: ExamCategory;

  /**
   * Field cũ của BE chủ được giữ để không làm vỡ dữ liệu/app đang dùng course.
   */
  @Prop({ type: Types.ObjectId, ref: 'Course', index: true })
  courseId?: Types.ObjectId;

  @Prop({ required: true })
  time: number;

  /**
   * Danh sách câu hỏi theo thứ tự hiển thị trong bộ đề.
   */
  @Prop({ type: [ExamQuestion], required: true, default: [] })
  questions: ExamQuestion[];

  @Prop({
    type: String,
    enum: Object.values(ExamStatus),
    default: ExamStatus.ACTIVE,
    index: true,
  })
  status: ExamStatus;

  createdAt?: Date;
  updatedAt?: Date;
}

export const ExamSchema = SchemaFactory.createForClass(Exam);

// Index phục vụ list, check duplicate và lọc theo category/status.
ExamSchema.index({ category: 1, status: 1 });
ExamSchema.index({ category: 1, name: 1 });
