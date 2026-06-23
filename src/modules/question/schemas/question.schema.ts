import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { ExamCategory } from '../../exams/schemas/exam.schema';

export type QuestionDocument = Question & Document;

export enum QuestionStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  OUTDATE = 'outDate',
}

export enum QuestionLanguage {
  EN = 'en',
  TH = 'th',
  KO = 'ko',
  ZH = 'zh',
  VI = 'vi',
}

export enum QuestionAnnotationField {
  CONTENT = 'content',
  OPTION = 'option',
  EXPLANATION = 'explanation',
}

@Schema({ _id: true })
export class QuestionOption {
  @Prop({ required: true, trim: true })
  key: string;

  @Prop({ required: true, trim: true })
  text: string;

  @Prop({ default: false })
  isCorrect: boolean;

  @Prop({ default: '', trim: true })
  audioKey?: string;
}

@Schema({ _id: false })
export class QuestionTranslationAnswer {
  @Prop({ required: true, trim: true, uppercase: true })
  id: string;

  @Prop({ required: true, trim: true })
  text: string;

  @Prop({ default: '', trim: true })
  audioKey?: string;
}

const QuestionTranslationAnswerSchema = SchemaFactory.createForClass(
  QuestionTranslationAnswer,
);

@Schema({ _id: false })
export class QuestionAnnotation {
  @Prop({ required: true, trim: true })
  term: string;

  @Prop({ default: '', trim: true })
  dictionaryId: string;

  @Prop({ required: true, min: 0 })
  startIndex: number;

  @Prop({ required: true, min: 1 })
  endIndex: number;

  @Prop({
    enum: Object.values(QuestionAnnotationField),
    default: QuestionAnnotationField.CONTENT,
    index: true,
  })
  field: QuestionAnnotationField;

  @Prop({ type: Number, default: null, min: 0 })
  optionIndex?: number | null;
}

const QuestionAnnotationSchema =
  SchemaFactory.createForClass(QuestionAnnotation);

@Schema({ _id: false })
export class QuestionTranslation {
  @Prop({ required: true, trim: true })
  content: string;

  @Prop({
    type: [QuestionTranslationAnswerSchema],
    required: true,
    default: [],
  })
  answers: QuestionTranslationAnswer[];

  @Prop({ default: '', trim: true })
  explanation?: string;

  @Prop({ default: '', trim: true })
  audioKey?: string;

  @Prop({ type: [QuestionAnnotationSchema], default: [] })
  annotations: QuestionAnnotation[];
}

const QuestionTranslationSchema =
  SchemaFactory.createForClass(QuestionTranslation);

@Schema({ _id: false })
export class QuestionLastEditedBy {
  @Prop({ default: '', trim: true })
  id: string;

  @Prop({ default: '', trim: true })
  username: string;

  @Prop({ default: '', trim: true })
  displayName: string;
}

const QuestionLastEditedBySchema =
  SchemaFactory.createForClass(QuestionLastEditedBy);

@Schema({
  timestamps: true,
  collection: 'questions',
  toJSON: { virtuals: true },
  toObject: { virtuals: true },
})
export class Question {
  @Prop({ required: true, trim: true, uppercase: true })
  correctAnswerId: string;

  @Prop({
    type: Map,
    of: QuestionTranslationSchema,
    default: {},
  })
  translations: Map<QuestionLanguage, QuestionTranslation>;

  content?: string;

  options?: QuestionOption[];

  @Prop({
    type: String,
    enum: Object.values(ExamCategory),
    required: true,
    index: true,
  })
  category: ExamCategory;

  @Prop({ type: Number, default: null, min: 1, max: 14, index: true })
  topicNumber?: number | null;

  @Prop({
    type: String,
    enum: Object.values(QuestionStatus),
    default: QuestionStatus.ACTIVE,
    index: true,
  })
  status: QuestionStatus;

  explanation?: string;

  @Prop({ default: false })
  isLawUpdating: boolean;

  @Prop({ default: false })
  isPriority: boolean;

  @Prop({ default: '', trim: true })
  youtubeUrl: string;

  audioKey?: string;

  annotations?: QuestionAnnotation[];

  @Prop({ type: QuestionLastEditedBySchema, default: null })
  lastEditedBy?: QuestionLastEditedBy | null;
}

export const QuestionSchema = SchemaFactory.createForClass(Question);

// Virtual id giúp response thống nhất mà không thay đổi _id đang lưu trong MongoDB.
QuestionSchema.virtual('id').get(function (this: QuestionDocument) {
  return this._id?.toString();
});

// Audio key cần index riêng để cleanup chỉ lookup theo danh sách key đang định xóa.
QuestionSchema.index({ 'translations.en.audioKey': 1 });
QuestionSchema.index({ 'translations.en.answers.audioKey': 1 });
QuestionSchema.index({ 'translations.th.audioKey': 1 });
QuestionSchema.index({ 'translations.th.answers.audioKey': 1 });
QuestionSchema.index({ 'translations.ko.audioKey': 1 });
QuestionSchema.index({ 'translations.ko.answers.audioKey': 1 });
QuestionSchema.index({ 'translations.zh.audioKey': 1 });
QuestionSchema.index({ 'translations.zh.answers.audioKey': 1 });
QuestionSchema.index({ 'translations.vi.audioKey': 1 });
QuestionSchema.index({ 'translations.vi.answers.audioKey': 1 });

// Index phục vụ list/filter, random theo chuyên đề và so trùng nội dung khi quản trị.
QuestionSchema.index({ category: 1, topicNumber: 1, status: 1 });
QuestionSchema.index({ 'translations.vi.content': 'text' });
