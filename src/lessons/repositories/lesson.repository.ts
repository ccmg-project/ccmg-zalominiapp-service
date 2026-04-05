import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Lesson, LessonDocument } from '../schemas/lesson.schema';
import {
  LessonQueryRequestDto,
  LESSON_SORT_FIELDS,
  LessonSortField,
} from '../dto/request/lesson-query.request.dto';

export type LessonResponse = Lesson & {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

@Injectable()
export class LessonRepository {
  constructor(
    @InjectModel(Lesson.name)
    private readonly lessonModel: Model<LessonDocument>,
  ) {}

  /**
   * Build a Mongoose filter object from the query parameters.
   * Applies topicId, optional text search, and hasVideo filter.
   */
  private buildFilter(
    topicId: string,
    query: LessonQueryRequestDto,
  ): Record<string, unknown> {
    const filter: Record<string, unknown> = {
      topicId: new Types.ObjectId(topicId),
    };

    if (query.search) {
      filter.name = { $regex: query.search, $options: 'i' };
    }

    if (query.hasVideo === true) {
      filter.videoUrl = { $nin: [null, ''] };
    } else if (query.hasVideo === false) {
      filter.videoUrl = { $in: [null, ''] };
    }

    return filter;
  }

  /**
   * Build a Mongoose sort object with whitelisted field validation.
   * Falls back to 'order' if the requested sortBy is not in the whitelist.
   */
  private buildSort(query: LessonQueryRequestDto): Record<string, 1 | -1> {
    const sortField: LessonSortField = (
      LESSON_SORT_FIELDS as readonly string[]
    ).includes(query.sortBy ?? '')
      ? (query.sortBy as LessonSortField)
      : 'order';
    const sortDirection = query.sortOrder === 'desc' ? -1 : 1;
    const sort: Record<string, 1 | -1> = { [sortField]: sortDirection };

    // Secondary sort for stable ordering
    if (sortField !== 'createdAt') {
      sort.createdAt = 1;
    }

    return sort;
  }

  /**
   * Find lessons by topic ID with filtering, sorting, and pagination.
   * Uses Promise.all for parallel find + countDocuments queries.
   */
  async findByTopicId(
    topicId: string,
    query: LessonQueryRequestDto,
  ): Promise<{ data: LessonResponse[]; total: number }> {
    const { page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const filter = this.buildFilter(topicId, query);
    const sort = this.buildSort(query);

    const [data, total] = await Promise.all([
      this.lessonModel
        .find(filter)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean<LessonResponse[]>()
        .exec(),
      this.lessonModel.countDocuments(filter).exec(),
    ]);

    return { data, total };
  }
}
