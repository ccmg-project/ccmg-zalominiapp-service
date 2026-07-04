import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { ExamCategory } from '../../exams/schemas/exam.schema';

export type LessonDocument = Lesson & Document;

@Schema({ timestamps: true, collection: 'lessons' })
export class Lesson {
  @Prop({ required: true, trim: true })
  lessonName: string;

  @Prop({ required: true, min: 0 })
  order: number;

  @Prop({ type: Types.ObjectId, ref: 'Topic', required: true, index: true })
  topicId: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(ExamCategory),
    required: true,
    index: true,
  })
  category: ExamCategory;

  @Prop({ default: '' })
  description: string;

  @Prop({ required: true })
  content: string;

  @Prop({ required: true })
  imageUrl: string;
}

export const LessonSchema = SchemaFactory.createForClass(Lesson);

// Tối ưu danh sách, kiểm tra thứ tự và kiểm tra trùng tên trong cùng chủ đề.
LessonSchema.index({ topicId: 1, order: 1 });
LessonSchema.index({ topicId: 1, lessonName: 1 });
