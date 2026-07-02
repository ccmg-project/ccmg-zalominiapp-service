import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { ExamCategory } from '../../exams/schemas/exam.schema';

export type TopicDocument = Topic & Document;

@Schema({ timestamps: true, collection: 'topics' })
export class Topic {
  @Prop({ required: true, trim: true })
  topicName: string;

  @Prop({
    type: String,
    enum: Object.values(ExamCategory),
    required: true,
    index: true,
  })
  category: ExamCategory;

  @Prop({ default: '' })
  description: string;
}

export const TopicSchema = SchemaFactory.createForClass(Topic);

// Tối ưu truy vấn danh sách và kiểm tra trùng tên theo từng nhóm nội dung.
TopicSchema.index({ category: 1, topicName: 1 });
