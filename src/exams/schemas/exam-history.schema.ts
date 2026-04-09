import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type ExamHistoryDocument = ExamHistory & Document;

@Schema({ _id: false }) // Tắt tự động tạo _id cho sub-document
class AnswerHistory {
    @Prop({ type: Types.ObjectId, ref: 'Question', required: true })
    questionId: Types.ObjectId;

    @Prop({ required: true })
    chosenOption: string;

    @Prop({ required: true })
    isCorrect: boolean;

    @Prop({ type: [String], required: true })
    displayOrder: string[];
}

@Schema({ timestamps: true }) // Tự động quản lý createdAt và updatedAt
export class ExamHistory {
    @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
    userId: Types.ObjectId;

    @Prop({ type: Types.ObjectId, ref: 'Exam', required: true, index: true })
    examId: Types.ObjectId;

    @Prop({ required: true })
    score: number;

    @Prop({ required: true })
    totalQuestions: number;

    @Prop({ required: true })
    correctQuestions: number; // Đổi từ correctCount thành correctQuestions cho khớp DB

    @Prop({ type: [AnswerHistory], required: true, default: [] })
    answers: AnswerHistory[];

    @Prop({ required: true, type: Date })
    startedAt: Date;

    @Prop({ required: true, type: Date })
    submittedAt: Date; // Đổi từ submissionTime thành submittedAt

    @Prop({ required: true })
    timeTakenSeconds: number; // Thêm trường lưu thời gian làm bài

    @Prop({ type: [{ type: Types.ObjectId, ref: 'Question' }], required: true, default: [] })
    questionOrder: Types.ObjectId[];
}

export const ExamHistorySchema = SchemaFactory.createForClass(ExamHistory);
