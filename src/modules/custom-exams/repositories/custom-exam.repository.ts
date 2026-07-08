import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  ExamHistory,
  ExamHistoryDocument,
} from '../../exams/schemas/exam-history.schema';
import { ExamCategory, ExamStatus } from '../../exams/schemas/exam.schema';
import {
  Question,
  QuestionDocument,
  QuestionLanguage,
  QuestionStatus,
} from '../../questions/schemas/question.schema';
import { CustomExam, CustomExamDocument } from '../schemas/custom-exam.schema';

export type QuestionTopicProjection = {
  _id: Types.ObjectId;
  topicNumber?: number | null;
};

@Injectable()
export class CustomExamRepository {
  constructor(
    @InjectModel(CustomExam.name)
    private readonly customExamModel: Model<CustomExamDocument>,
    @InjectModel(Question.name)
    private readonly questionModel: Model<QuestionDocument>,
    @InjectModel(ExamHistory.name)
    private readonly examHistoryModel: Model<ExamHistoryDocument>,
  ) {}

  async existsByUserIdAndCategory(
    userId: Types.ObjectId,
    category: ExamCategory,
  ): Promise<boolean> {
    const existingCustomExam = await this.customExamModel
      .exists({ userId, category })
      .exec();
    return Boolean(existingCustomExam);
  }

  async createCustomExam(payload: {
    userId: Types.ObjectId;
    name: string;
    category: ExamCategory;
    time: number;
    status: ExamStatus;
    questionOrder: Types.ObjectId[];
  }): Promise<CustomExamDocument> {
    return new this.customExamModel(payload).save();
  }

  async findByUserIdAndCategory(
    userId: Types.ObjectId,
    category: ExamCategory,
  ): Promise<CustomExamDocument | null> {
    return this.customExamModel.findOne({ userId, category }).exec();
  }

  async deleteByUserIdAndCategory(
    userId: Types.ObjectId,
    category: ExamCategory,
  ): Promise<CustomExamDocument | null> {
    return this.customExamModel.findOneAndDelete({ userId, category }).exec();
  }

  async deleteManyByUserId(userId: Types.ObjectId): Promise<number> {
    const result = await this.customExamModel.deleteMany({ userId }).exec();
    return result.deletedCount ?? 0;
  }

  async deleteByIdAndUserId(
    customExamId: Types.ObjectId,
    userId: Types.ObjectId,
  ): Promise<void> {
    await this.customExamModel
      .deleteOne({
        _id: customExamId,
        userId,
      })
      .exec();
  }

  async createExamHistory(
    payload: Partial<ExamHistory>,
  ): Promise<ExamHistoryDocument> {
    const history = new this.examHistoryModel(payload);
    await history.save();
    return history;
  }

  async pickRandomActiveQuestionIdsByTopics(
    category: ExamCategory,
    topicNumbers: number[],
    count: number,
    excludeIds: Types.ObjectId[],
    language?: QuestionLanguage,
  ): Promise<Types.ObjectId[]> {
    const questions = await this.questionModel
      .aggregate<{ _id: Types.ObjectId }>([
        {
          $match: {
            category,
            status: QuestionStatus.ACTIVE,
            topicNumber: { $in: topicNumbers },
            _id: { $nin: excludeIds },
            ...this.buildLanguageFilter(language),
          },
        },
        { $sample: { size: count } },
        { $project: { _id: 1 } },
      ])
      .exec();

    return questions.map((question) => question._id);
  }

  async findQuestionsByIds(
    questionIds: Types.ObjectId[],
  ): Promise<QuestionDocument[]> {
    return this.questionModel.find({ _id: { $in: questionIds } }).exec();
  }

  async findActiveQuestionTopicsByIds(
    category: ExamCategory,
    questionIds: Types.ObjectId[],
  ): Promise<QuestionTopicProjection[]> {
    return this.questionModel
      .find({
        _id: { $in: questionIds },
        category,
        status: QuestionStatus.ACTIVE,
      })
      .select('_id topicNumber')
      .lean<QuestionTopicProjection[]>()
      .exec();
  }

  private buildLanguageFilter(language?: QuestionLanguage) {
    if (!language) return {};

    return {
      [`translations.${language}.content`]: {
        $exists: true,
        $ne: '',
      },
    };
  }
}
