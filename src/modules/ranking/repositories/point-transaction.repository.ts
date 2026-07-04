import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { CreatePointTransactionInput } from '../interfaces/ranking-repository.interface';
import {
  PointTransaction,
  PointTransactionDocument,
} from '../schemas/point-transaction.schema';

@Injectable()
export class PointTransactionRepository {
  constructor(
    @InjectModel(PointTransaction.name)
    private readonly transactionModel: Model<PointTransactionDocument>,
  ) {}

  async findByIdempotencyKey(
    idempotencyKey: string,
    session?: ClientSession,
  ): Promise<PointTransaction | null> {
    return this.transactionModel
      .findOne({ idempotencyKey })
      .session(session ?? null)
      .lean()
      .exec();
  }

  async create(
    input: CreatePointTransactionInput,
    session?: ClientSession,
  ): Promise<void> {
    await this.transactionModel.create(
      [
        {
          userId: input.userId,
          eventType: input.eventType,
          sourceId: input.sourceId,
          idempotencyKey: input.idempotencyKey,
          requestedPoints: input.requestedPoints,
          awardedPoints: input.awardedPoints,
          dailyCapApplied: input.dailyCapApplied,
          metadata: input.metadata,
          createdAt: input.occurredAt,
          updatedAt: input.occurredAt,
        },
      ],
      { session },
    );
  }

  async getDailyAwardedPoints(
    userId: Types.ObjectId,
    date: Date,
    session?: ClientSession,
  ): Promise<number> {
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    const result = await this.transactionModel
      .aggregate<{ total: number }>([
        {
          $match: {
            userId,
            createdAt: { $gte: start, $lt: end },
          },
        },
        { $group: { _id: null, total: { $sum: '$awardedPoints' } } },
      ])
      .session(session ?? null)
      .exec();

    return result[0]?.total ?? 0;
  }

  async paginateByUser(userId: Types.ObjectId, page = 1, limit = 20) {
    const normalizedPage = Math.max(Number(page) || 1, 1);
    const normalizedLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const skip = (normalizedPage - 1) * normalizedLimit;
    const filter = { userId };

    const [data, total] = await Promise.all([
      this.transactionModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(normalizedLimit)
        .lean()
        .exec(),
      this.transactionModel.countDocuments(filter).exec(),
    ]);

    return {
      data,
      meta: {
        total,
        page: normalizedPage,
        limit: normalizedLimit,
        totalPages: total > 0 ? Math.ceil(total / normalizedLimit) : 1,
      },
    };
  }
}
