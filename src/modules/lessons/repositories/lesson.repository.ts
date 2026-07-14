import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { escapeRegex } from '../../../common/utils/text-sanitizer.util';
import { ExamCategory } from 'src/modules/exams/public-api';
import {
  LESSON_SORT_FIELDS,
  LessonQueryRequestDto,
  LessonSortField,
} from '../dto/request/lesson-query.request.dto';
import { Lesson, LessonDocument } from '../schemas/lesson.schema';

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
   * Tạo regex so trùng linh hoạt để bỏ qua khác biệt hoa thường và số lượng khoảng trắng.
   */
  private createExactFlexibleRegex(value: string): RegExp {
    const escaped = escapeRegex(value.trim()).replace(/\s+/g, '\\s+');
    return new RegExp(`^${escaped}$`, 'i');
  }

  /**
   * Tạo điều kiện lọc bài học theo category, topic và từ khóa tìm kiếm.
   */
  private buildFilter(
    category: ExamCategory,
    topicId: string,
    query: LessonQueryRequestDto,
  ): Record<string, unknown> {
    const filter: Record<string, unknown> = {
      category,
      topicId: new Types.ObjectId(topicId),
    };

    if (query.search) {
      filter.lessonName = { $regex: escapeRegex(query.search), $options: 'i' };
    }

    return filter;
  }

  /**
   * Chỉ cho phép sort theo field hợp lệ để tránh truyền field tùy ý xuống database.
   */
  private buildSort(query: LessonQueryRequestDto): Record<string, 1 | -1> {
    const sortField: LessonSortField = (
      LESSON_SORT_FIELDS as readonly string[]
    ).includes(query.sortBy ?? '')
      ? (query.sortBy as LessonSortField)
      : 'order';
    const sortDirection = query.sortOrder === 'desc' ? -1 : 1;

    return { [sortField]: sortDirection };
  }

  /**
   * Lấy danh sách bài học theo topic, có phân trang và tìm kiếm.
   */
  async findByTopicId(
    category: ExamCategory,
    topicId: string,
    query: LessonQueryRequestDto,
  ): Promise<{ data: LessonResponse[]; total: number }> {
    const { page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;
    const filter = this.buildFilter(category, topicId, query);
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

  /**
   * Lấy chi tiết bài học theo ID để service kiểm tra topic/category trước khi trả dữ liệu.
   */
  async findById(id: string): Promise<LessonResponse | null> {
    return this.lessonModel.findById(id).lean<LessonResponse>().exec();
  }

  /**
   * Lấy bài học có thứ tự lớn nhất để tự sinh order tiếp theo.
   */
  async findLastOrder(topicId: string): Promise<number | null> {
    const lesson = await this.lessonModel
      .findOne({ topicId: new Types.ObjectId(topicId) })
      .sort({ order: -1 })
      .select('order')
      .lean<{ order?: number }>()
      .exec();

    return Number.isInteger(lesson?.order) ? Number(lesson?.order) : null;
  }

  /**
   * Kiểm tra tên bài học đã tồn tại trong cùng topic hay chưa.
   */
  async existsByName(
    topicId: string,
    lessonName: string,
    excludeId?: string,
  ): Promise<boolean> {
    const filter: Record<string, unknown> = {
      topicId: new Types.ObjectId(topicId),
      lessonName: { $regex: this.createExactFlexibleRegex(lessonName) },
    };

    if (excludeId && Types.ObjectId.isValid(excludeId)) {
      filter._id = { $ne: new Types.ObjectId(excludeId) };
    }

    return Boolean(await this.lessonModel.exists(filter));
  }

  /**
   * Kiểm tra thứ tự bài học đã được dùng trong cùng topic hay chưa.
   */
  async existsByOrder(
    topicId: string,
    order: number,
    excludeId?: string,
  ): Promise<boolean> {
    const filter: Record<string, unknown> = {
      topicId: new Types.ObjectId(topicId),
      order,
    };

    if (excludeId && Types.ObjectId.isValid(excludeId)) {
      filter._id = { $ne: new Types.ObjectId(excludeId) };
    }

    return Boolean(await this.lessonModel.exists(filter));
  }

  /**
   * Tạo bài học mới trong topic đã được validate ở service.
   */
  async create(data: Partial<Lesson>): Promise<LessonResponse> {
    const created = await this.lessonModel.create(data);
    return created.toObject() as unknown as LessonResponse;
  }

  /**
   * Cập nhật bài học và trả về dữ liệu mới nhất sau khi lưu.
   */
  async updateById(
    id: string,
    data: Partial<Lesson>,
  ): Promise<LessonResponse | null> {
    return this.lessonModel
      .findByIdAndUpdate(id, data, { returnDocument: 'after' })
      .lean<LessonResponse>()
      .exec();
  }

  /**
   * Xóa bài học theo ID.
   */
  async deleteById(id: string): Promise<LessonResponse | null> {
    return this.lessonModel.findByIdAndDelete(id).lean<LessonResponse>().exec();
  }

  async deleteByTopicId(topicId: string): Promise<number> {
    const result = await this.lessonModel
      .deleteMany({ topicId: new Types.ObjectId(topicId) })
      .exec();

    return Number(result.deletedCount || 0);
  }

  async deleteByTopicId(topicId: string): Promise<number> {
    const result = await this.lessonModel
      .deleteMany({ topicId: new Types.ObjectId(topicId) })
      .exec();

    return Number(result.deletedCount || 0);
  }
}
