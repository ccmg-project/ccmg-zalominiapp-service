import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { User } from '../../user/schemas/user.schema';
import { Exam } from './exam.schema';

export type ExamHistoryDocument = ExamHistory & Document;

@Schema({ _id: false })
class AnswerHistory {
    @Prop({ type: Types.ObjectId, ref: 'Question', required: true })
    questionId: Types.ObjectId;

    @Prop({ required: true })
    chosenOption: string;

    @Prop({ required: true })
    isCorrect: boolean;
}

@Schema({ timestamps: true })
export class ExamHistory {
    @Prop({ type: Types.ObjectId, ref: 'User', required: true })
    userId: Types.ObjectId;

    @Prop({ type: Types.ObjectId, ref: 'Exam', required: true })
    examId: Types.ObjectId;

    @Prop({ required: true })
    score: number;

    @Prop({ required: true })
    totalQuestions: number;

    @Prop({ required: true })
    correctQuestions: number;

    @Prop({ type: [AnswerHistory], required: true })
    answers: AnswerHistory[];

    @Prop({ required: true })
    startedAt: Date;

    @Prop({ required: true })
    submittedAt: Date;
}

export const ExamHistorySchema = SchemaFactory.createForClass(ExamHistory);
