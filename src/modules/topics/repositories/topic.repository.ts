import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { escapeRegex } from '../../../common/utils/text-sanitizer.util';
import { ExamCategory } from '../../exams/schemas/exam.schema';
import { Lesson, LessonDocument } from '../../lessons/schemas/lesson.schema';
import {
  TOPIC_SORT_FIELDS,
  TopicQueryRequestDto,
  TopicSortField,
} from '../dto/request/topic-query.request.dto';
import { Topic, TopicDocument } from '../schemas/topic.schema';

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
    @InjectModel(Lesson.name)
    private readonly lessonModel: Model<LessonDocument>,
  ) {}

  /**
   * Tạo regex so trùng linh hoạt để bỏ qua khác biệt hoa thường và số lượng khoảng trắng.
   */
  private createExactFlexibleRegex(value: string): RegExp {
    const escaped = escapeRegex(value.trim()).replace(/\s+/g, '\\s+');
    return new RegExp(`^${escaped}$`, 'i');
  }

  /**
   * Tạo điều kiện lọc danh sách chủ đề theo category và từ khóa tìm kiếm.
   */
  private buildFilter(
    category: ExamCategory,
    query: TopicQueryRequestDto,
  ): Record<string, unknown> {
    const filter: Record<string, unknown> = { category };

    if (query.search) {
      filter.topicName = { $regex: escapeRegex(query.search), $options: 'i' };
    }

    return filter;
  }

  /**
   * Chỉ cho phép sort theo field hợp lệ để tránh truyền field tùy ý xuống database.
   */
  private buildSort(query: TopicQueryRequestDto): Record<string, 1 | -1> {
    const sortField: TopicSortField = (
      TOPIC_SORT_FIELDS as readonly string[]
    ).includes(query.sortBy ?? '')
      ? (query.sortBy as TopicSortField)
      : 'createdAt';
    const sortDirection = query.sortOrder === 'asc' ? 1 : -1;

    return { [sortField]: sortDirection };
  }

  /**
   * Lấy danh sách chủ đề theo category, có phân trang và tìm kiếm.
   */
  async findByCategory(
    category: ExamCategory,
    query: TopicQueryRequestDto,
  ): Promise<{ data: TopicResponse[]; total: number }> {
    const { page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;
    const filter = this.buildFilter(category, query);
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
   * Lấy chi tiết chủ đề theo ID để service kiểm tra category trước khi trả dữ liệu.
   */
  async findById(id: string): Promise<TopicResponse | null> {
    return this.topicModel.findById(id).lean<TopicResponse>().exec();
  }

  /**
   * Kiểm tra tên chủ đề đã tồn tại trong cùng category hay chưa.
   */
  async existsByName(
    category: ExamCategory,
    topicName: string,
    excludeId?: string,
  ): Promise<boolean> {
    const filter: Record<string, unknown> = {
      category,
      topicName: { $regex: this.createExactFlexibleRegex(topicName) },
    };

    if (excludeId && Types.ObjectId.isValid(excludeId)) {
      filter._id = { $ne: new Types.ObjectId(excludeId) };
    }

    return Boolean(await this.topicModel.exists(filter));
  }

  /**
   * Tạo chủ đề mới trong category đã được validate ở service.
   */
  async create(data: Partial<Topic>): Promise<TopicResponse> {
    const created = await this.topicModel.create(data);
    return created.toObject() as unknown as TopicResponse;
  }

  /**
   * Cập nhật chủ đề và trả về dữ liệu mới nhất sau khi lưu.
   */
  async updateById(
    id: string,
    data: Partial<Topic>,
  ): Promise<TopicResponse | null> {
    return this.topicModel
      .findByIdAndUpdate(id, data, { returnDocument: 'after' })
      .lean<TopicResponse>()
      .exec();
  }

  /**
   * Xóa chủ đề kèm toàn bộ bài học con để không để lại dữ liệu mồ côi.
   */
  async deleteTopicWithLessons(id: string): Promise<{
    deletedTopic: TopicResponse | null;
    deletedLessonCount: number;
  }> {
    const topicObjectId = new Types.ObjectId(id);
    const lessonResult = await this.lessonModel
      .deleteMany({ topicId: topicObjectId })
      .exec();
    const deletedTopic = await this.topicModel
      .findByIdAndDelete(topicObjectId)
      .lean<TopicResponse>()
      .exec();

    return {
      deletedTopic,
      deletedLessonCount: Number(lessonResult.deletedCount || 0),
    };
  }
}
