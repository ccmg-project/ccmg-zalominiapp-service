import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { WrongQuestion, WrongQuestionDocument, WrongQuestionStatus } from '../schemas/wrong-question.schema';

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
  ): Promise<void> {
    await this.model.findOneAndUpdate(
      {
        userId: new Types.ObjectId(userId),
        questionId: new Types.ObjectId(questionId),
      },
      {
        $set: {
          originalExamId: examId ? new Types.ObjectId(examId) : undefined,
          status: WrongQuestionStatus.PENDING,
        },
        $setOnInsert: { attempts: 0 },
      },
      { upsert: true },
    );
  }

  async findPendingByUser(userId: string): Promise<WrongQuestion[]> {
    return this.model
      .find({
        userId: new Types.ObjectId(userId),
        status: WrongQuestionStatus.PENDING,
      })
      .populate('questionId')
      .exec();
  }

  async incrementAttempts(id: string): Promise<void> {
    await this.model.findByIdAndUpdate(id, { $inc: { attempts: 1 } });
  }

  async markAsSolved(id: string): Promise<void> {
    await this.model.findByIdAndUpdate(id, {
      $set: { status: WrongQuestionStatus.SOLVED },
    });
  }

  async delete(id: string): Promise<void> {
    await this.model.findByIdAndDelete(id);
  }

  async findById(id: string): Promise<WrongQuestionDocument | null> {
    return this.model.findById(id).populate('questionId').exec();
  }

  async getStatistics(userId: string) {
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
}
