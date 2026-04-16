import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Exam, ExamCategory, ExamDocument } from '../schemas/exam.schema';
import { from } from 'rxjs';

@Injectable()
export class ExamRepository {
  constructor(
    @InjectModel(Exam.name) private readonly examModel: Model<ExamDocument>,
  ) {}

  async create(createExamDto: Partial<Exam>): Promise<ExamDocument> {
    const newExam = new this.examModel(createExamDto);
    return newExam.save();
  }

  async findAll(): Promise<ExamDocument[]> {
    return this.examModel
      .find()
      .populate('questions.questionId')
      .sort({ createdAt: 1 })
      .exec();
  }

  async findById(id: string): Promise<ExamDocument | null> {
    return this.examModel.findById(id).populate('questions.questionId').exec();
  }

  async findByCategory(category: ExamCategory): Promise<ExamDocument[]> {
    return this.examModel
      .find({ category })
      .populate('questions.questionId')
      .sort({ createdAt: 1 })
      .exec();
  }

  async update(
    id: string,
    updateExamDto: Partial<Exam>,
  ): Promise<ExamDocument | null> {
    return this.examModel
      .findByIdAndUpdate(id, updateExamDto, { new: true })
      .exec();
  }

  async delete(id: string): Promise<ExamDocument | null> {
    return this.examModel.findByIdAndDelete(id).exec();
  }

  async findHistoryDetailWithQuestions(historyId: string, userId?: string) {
    const hId = new Types.ObjectId(historyId);

    const query: any = { _id: hId };
    if (userId) {
      query.userId = new Types.ObjectId(userId);
    }

    const history = await this.examModel.db
      .collection('examhistories')
      .findOne(query);
    if (!history) return [];

    const examId = history.examId;

    return await this.examModel.db
      .collection('exams')
      .aggregate([
        { $match: { _id: examId } },

        { $unwind: '$questions' },

        {
          $lookup: {
            from: 'questions',
            localField: 'questions.questionId',
            foreignField: '_id',
            as: 'qDetail',
          },
        },
        { $unwind: { path: '$qDetail', preserveNullAndEmptyArrays: true } },

        {
          $lookup: {
            from: 'examhistories',
            let: { qId: '$questions.questionId' },
            pipeline: [
              { $match: { _id: hId } },
              { $unwind: '$answers' },
              { $match: { $expr: { $eq: ['$answers.questionId', '$$qId'] } } },
            ],
            as: 'userAnswer',
          },
        },
        { $unwind: { path: '$userAnswer', preserveNullAndEmptyArrays: true } },

        {
          $group: {
            _id: hId,
            examId: { $first: '$_id' },
            score: { $first: history.score },
            totalQuestions: { $first: '$totalQuestions' },
            correctQuestions: { $first: history.correctQuestions },
            questionOrder: {
              $first: { $literal: history.questionOrder || null },
            },
            details: {
              $push: {
                questionId: '$questions.questionId',
                content: { $ifNull: ['$qDetail.content', 'Câu hỏi đã bị xoá'] },
                options: { $ifNull: ['$qDetail.options', []] },
                explanation: { $ifNull: ['$qDetail.explanation', null] },

                chosenOption: {
                  $ifNull: ['$userAnswer.answers.chosenOption', null],
                },
                isCorrect: {
                  $ifNull: ['$userAnswer.answers.isCorrect', false],
                },
                isSkipped: {
                  $eq: [
                    { $ifNull: ['$userAnswer.answers.chosenOption', null] },
                    null,
                  ],
                },
                displayOrder: {
                  $ifNull: ['$userAnswer.answers.displayOrder', null],
                },
              },
            },
          },
        },
      ])
      .toArray();
  }
}
