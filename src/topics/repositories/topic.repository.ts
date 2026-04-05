import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Topic, TopicDocument } from '../schemas/topic.schema';
import {
  TopicQueryRequestDto,
  TOPIC_SORT_FIELDS,
  TopicSortField,
} from '../dto/request/topic-query.request.dto';

export type TopicResponse = Topic & {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

@Injectable()
export class TopicRepository {
  constructor(
    @InjectModel(Topic.name)
    private readonly topicModel: Model<TopicDocument>,
  ) {}

  /**
   * Build a Mongoose filter object from the query parameters.
   * Applies courseId and optional text search on name.
   */
  private buildFilter(
    courseId: string,
    query: TopicQueryRequestDto,
  ): Record<string, unknown> {
    const filter: Record<string, unknown> = {
      courseId: new Types.ObjectId(courseId),
    };

    if (query.search) {
      filter.name = { $regex: query.search, $options: 'i' };
    }

    return filter;
  }

  /**
   * Build a Mongoose sort object with whitelisted field validation.
   * Falls back to 'order' if the requested sortBy is not in the whitelist.
   */
  private buildSort(query: TopicQueryRequestDto): Record<string, 1 | -1> {
    const sortField: TopicSortField = (
      TOPIC_SORT_FIELDS as readonly string[]
    ).includes(query.sortBy ?? '')
      ? (query.sortBy as TopicSortField)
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
   * Find topics by course ID with filtering, sorting, and pagination.
   * Uses Promise.all for parallel find + countDocuments queries.
   */
  async findByCourseId(
    courseId: string,
    query: TopicQueryRequestDto,
  ): Promise<{ data: TopicResponse[]; total: number }> {
    const { page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const filter = this.buildFilter(courseId, query);
    const sort = this.buildSort(query);

    const [data, total] = await Promise.all([
      this.topicModel
        .find(filter)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean<TopicResponse[]>()
        .exec(),
      this.topicModel.countDocuments(filter).exec(),
    ]);

    return { data, total };
  }

  /**
   * Find a single topic by its ID.
   */
  async findById(id: string): Promise<TopicResponse | null> {
    return this.topicModel.findById(id).lean<TopicResponse>().exec();
  }
}
