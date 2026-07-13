import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import {
  ExamCategory,
  ExamHistoryRepository,
  ExamStatus,
} from 'src/modules/exams/public-api';
import {
  QuestionLanguage,
  QuestionRepository,
  QuestionTopicProjection,
} from 'src/modules/questions/public-api';
import { CustomExam, CustomExamDocument } from '../schemas/custom-exam.schema';

@Injectable()
export class CustomExamRepository {
  constructor(
    @InjectModel(CustomExam.name)
    private readonly customExamModel: Model<CustomExamDocument>,
    private readonly questionRepository: QuestionRepository,
    private readonly examHistoryRepository: ExamHistoryRepository,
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
    options?: { session?: ClientSession },
  ): Promise<void> {
    await this.customExamModel
      .deleteOne({
        _id: customExamId,
        userId,
      })
      .session(options?.session ?? null)
      .exec();
  }

  async createExamHistory(
    payload: Parameters<ExamHistoryRepository['create']>[0],
    options?: { session?: ClientSession },
  ): ReturnType<ExamHistoryRepository['create']> {
    return this.examHistoryRepository.create(payload, options);
  }

  async pickRandomActiveQuestionIdsByTopics(
    category: ExamCategory,
    topicNumbers: number[],
    count: number,
    excludeIds: Types.ObjectId[],
    language?: QuestionLanguage,
  ): Promise<Types.ObjectId[]> {
    return this.questionRepository.pickRandomActiveIdsByTopics(
      category,
      topicNumbers,
      count,
      excludeIds,
      language,
    );
  }

  async findQuestionsByIds(questionIds: Types.ObjectId[]) {
    return this.questionRepository.findByObjectIds(questionIds);
  }

  async findActiveQuestionTopicsByIds(
    category: ExamCategory,
    questionIds: Types.ObjectId[],
  ): Promise<QuestionTopicProjection[]> {
    return this.questionRepository.findActiveTopicsByIds(category, questionIds);
  }
}
