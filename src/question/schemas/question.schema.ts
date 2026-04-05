import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { ExamCategory } from '../../exams/schemas/exam.schema';

export type QuestionDocument = Question & Document;

// Định nghĩa cấu trúc cho từng lựa chọn đáp án
@Schema({ _id: false }) // Không cần tạo ID riêng cho từng đáp án nhỏ
class Option {
  @Prop({ required: true })
  key: string; // A, B, C, D

  @Prop({ required: true })
  text: string; // Nội dung đáp án

  @Prop({ required: true })
  isCorrect: boolean; // Đáp án đúng
}

@Schema({ timestamps: true })
export class Question {
  @Prop({ required: true })
  content: string;

  @Prop({ type: [Option], required: true })
  options: Option[];
  
  @Prop({ type: Types.ObjectId, ref: 'Course', index: true })
  courseId: Types.ObjectId;
  
  // Thêm trường này để phân loại câu hỏi
  @Prop({
    type: String,
    enum: Object.values(ExamCategory),
    required: true,
    index: true,
  })
  category: ExamCategory;

  @Prop()
  explanation?: string;
}

export const QuestionSchema = SchemaFactory.createForClass(Question);

// Đánh index để tìm kiếm nhanh nội dung câu hỏi hoặc lọc theo tag
QuestionSchema.index({ content: 'text', tags: 1 });
