import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Bookmark, BookmarkDocument } from '../schemas/bookmark.schema';
import { QuestionDocument } from '../../questions/schemas/question.schema';

export interface PaginatedBookmarks {
  data: QuestionDocument[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

@Injectable()
export class BookmarkRepository {
  constructor(
    @InjectModel(Bookmark.name)
    private readonly bookmarkModel: Model<BookmarkDocument>,
  ) {}

  /**
   * Bookmark a question. Idempotent — duplicate key error (11000) is silently ignored.
   */
  async bookmark(userId: string, questionId: string): Promise<void> {
    try {
      await this.bookmarkModel.create({
        userId: new Types.ObjectId(userId),
        questionId: new Types.ObjectId(questionId),
      });
    } catch (err: unknown) {
      // 11000 = MongoDB duplicate key — already bookmarked, treat as success
      if ((err as { code?: number }).code !== 11000) {
        throw err;
      }
    }
  }

  /**
   * Remove a bookmark. Idempotent — no error if not found.
   */
  async unmark(userId: string, questionId: string): Promise<void> {
    await this.bookmarkModel.deleteOne({
      userId: new Types.ObjectId(userId),
      questionId: new Types.ObjectId(questionId),
    });
  }

  /**
   * Bookmark multiple questions. Idempotent.
   */
  async bookmarkBulk(userId: string, questionIds: string[]): Promise<void> {
    const ops = questionIds.map((qId) => ({
      updateOne: {
        filter: {
          userId: new Types.ObjectId(userId),
          questionId: new Types.ObjectId(qId),
        },
        update: {
          $setOnInsert: {
            userId: new Types.ObjectId(userId),
            questionId: new Types.ObjectId(qId),
          },
        },
        upsert: true,
      },
    }));
    await this.bookmarkModel.bulkWrite(ops);
  }

  /**
   * Unbookmark multiple questions. Idempotent.
   */
  async unmarkBulk(userId: string, questionIds: string[]): Promise<void> {
    await this.bookmarkModel.deleteMany({
      userId: new Types.ObjectId(userId),
      questionId: { $in: questionIds.map((id) => new Types.ObjectId(id)) },
    });
  }

  /**
   * Clear all bookmarks of a user.
   */
  async clearAll(userId: string): Promise<void> {
    await this.bookmarkModel.deleteMany({
      userId: new Types.ObjectId(userId),
    });
  }

  /**
   * Get paginated bookmarked questions for a user.
   * Questions that have been deleted are filtered out.
   */
  async getBookmarked(
    userId: string,
    page: number,
    limit: number,
  ): Promise<PaginatedBookmarks> {
    const skip = (page - 1) * limit;

    const [bookmarks, total] = await Promise.all([
      this.bookmarkModel
        .find({ userId: new Types.ObjectId(userId) })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate<{ questionId: QuestionDocument }>('questionId')
        .exec(),
      this.bookmarkModel.countDocuments({
        userId: new Types.ObjectId(userId),
      }),
    ]);

    // Filter out bookmarks whose question has been deleted
    const questions = bookmarks
      .map((b) => b.questionId as QuestionDocument)
      .filter(Boolean);

    return {
      data: questions,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}
