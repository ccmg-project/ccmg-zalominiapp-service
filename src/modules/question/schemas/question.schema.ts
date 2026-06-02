import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { ExamCategory } from '../../exams/schemas/exam.schema';

export type QuestionDocument = Question & Document;

export enum QuestionStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  OUTDATE = 'outDate',
}

@Schema({ _id: true })
class Option {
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
class Annotation {
  @Prop({ required: true })
  term: string;

  @Prop({ type: Types.ObjectId, required: true })
  dictionaryId: Types.ObjectId;

  @Prop({ required: true })
  startIndex: number;

  @Prop({ required: true })
  endIndex: number;

  @Prop({ required: true })
  field: string;

  @Prop({ default: null })
  optionIndex?: number;
}

@Schema({ _id: false })
class LastEditedBy {
  @Prop({ type: Types.ObjectId, required: true })
  id: Types.ObjectId;

  @Prop({ required: true })
  username: string;

  @Prop({ required: true })
  displayName: string;
}

@Schema({ timestamps: true })
export class Question {
  @Prop({ required: true })
  content: string;

  @Prop({ type: [Option], required: true })
  options: Option[];

  @Prop({
    type: String,
    enum: Object.values(ExamCategory),
    required: true,
    index: true,
  })
  category: ExamCategory;

  @Prop()
  explanation?: string;

  @Prop({ default: false })
  isLawUpdating: boolean;

  @Prop({ default: false })
  isPriority: boolean;

  @Prop({ default: '' })
  youtubeUrl: string;

  @Prop({ required: false })
  audioKey?: string;

  @Prop({ type: [Annotation], default: [] })
  annotations: Annotation[];

  @Prop({
    type: String,
    enum: Object.values(QuestionStatus),
    default: QuestionStatus.ACTIVE,
  })
  status: string;

  @Prop({ required: false })
  topicNumber?: number;

  @Prop({ type: LastEditedBy, required: false })
  lastEditedBy?: LastEditedBy;
}

export const QuestionSchema = SchemaFactory.createForClass(Question);

QuestionSchema.index({ content: 'text' });
