import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  WrongQuestion,
  WrongQuestionDocument,
  WrongQuestionStatus,
} from '../schemas/wrong-question.schema';
import { QuestionSnapshot } from 'src/exams/schemas/exam-history.schema';

@Injectable()
export class WrongQuestionRepository {
  constructor(
    @InjectModel(WrongQuestion.name)
    private readonly model: Model<WrongQuestionDocument>,
  ) {}

  async upsertWrongQuestion(
    userId: string,
    questionId: string,
    examId?: string,
    questionSnapshot?: QuestionSnapshot,
  ): Promise<void> {
    const snapshot = questionSnapshot
      ? {
          ...questionSnapshot,
          options: questionSnapshot.options.map((option) => ({
            key: option.key,
            text: option.text,
            isCorrect: option.isCorrect,
            audioKey: option.audioKey,
          })),
        }
      : undefined;

    await this.model.findOneAndUpdate(
      {
        userId: new Types.ObjectId(userId),
        questionId: new Types.ObjectId(questionId),
      },
      {
        $set: {
          originalExamId: examId ? new Types.ObjectId(examId) : undefined,
          status: WrongQuestionStatus.PENDING,
          questionSnapshot: snapshot,
        },
        $setOnInsert: { attempts: 0 },
      },
      { upsert: true },
    );
  }

  async findPendingByUser(
    userId: string,
    page: number = 1,
    limit: number = 20,
  ): Promise<{ data: WrongQuestion[]; total: number }> {
    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.model
        .find({
          userId: new Types.ObjectId(userId),
          status: WrongQuestionStatus.PENDING,
        })
        .populate('questionId')
        .sort({ createdAt: -1 }) // Sắp xếp mới nhất lên đầu
        .skip(skip)
        .limit(limit)
        .exec(),
      this.model.countDocuments({
        userId: new Types.ObjectId(userId),
        status: WrongQuestionStatus.PENDING,
      }),
    ]);

    return { data, total };
  }

  async incrementAttempts(id: string): Promise<void> {
    await this.model.findByIdAndUpdate(id, { $inc: { attempts: 1 } });
  }

  async markAsSolved(id: string): Promise<void> {
    await this.model.findByIdAndUpdate(id, {
      $set: { status: WrongQuestionStatus.SOLVED },
    });
  }

  async deleteByQuestionIds(
    userId: string,
    questionIds: string[],
  ): Promise<void> {
    const ids = questionIds.map((id) => new Types.ObjectId(id));
    await this.model.deleteMany({
      userId: new Types.ObjectId(userId),
      questionId: { $in: ids },
    });
  }

  async findById(id: string): Promise<WrongQuestionDocument | null> {
    return this.model.findById(id).populate('questionId').exec();
  }

  async getStatistics(
    userId: string,
  ): Promise<{ total: number; pending: number; solved: number }> {
    const stats = await this.model.aggregate([
      { $match: { userId: new Types.ObjectId(userId) } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          pending: {
            $sum: {
              $cond: [{ $eq: ['$status', WrongQuestionStatus.PENDING] }, 1, 0],
            },
          },
          solved: {
            $sum: {
              $cond: [{ $eq: ['$status', WrongQuestionStatus.SOLVED] }, 1, 0],
            },
          },
        },
      },
    ]);

    return stats[0] || { total: 0, pending: 0, solved: 0 };
  }
  async deleteAllByUser(userId: string): Promise<void> {
    await this.model.deleteMany({
      userId: new Types.ObjectId(userId),
    });
  }

  async deleteById(id: string): Promise<void> {
    await this.model.findByIdAndDelete(id);
  }

  async markAsSolvedBulk(userId: string, ids: string[]): Promise<void> {
    await this.model.updateMany(
      {
        _id: { $in: ids },
        userId: new Types.ObjectId(userId),
      },
      { $set: { status: WrongQuestionStatus.SOLVED } },
    );
  }

  async deleteByIdsBulk(userId: string, ids: string[]): Promise<void> {
    await this.model.deleteMany({
      _id: { $in: ids },
      userId: new Types.ObjectId(userId),
    });
  }
}
