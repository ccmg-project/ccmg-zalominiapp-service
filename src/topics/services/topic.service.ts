import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { TopicRepository } from '../repositories/topic.repository';
import { CourseRepository } from '../../courses/repositories/course.repository';
import { TopicQueryDto } from '../dto/topic-query.dto';

@Injectable()
export class TopicService {
  constructor(
    private readonly topicRepository: TopicRepository,
    private readonly courseRepository: CourseRepository,
  ) {}

  private async validateCourseExists(courseId: string) {
    if (!Types.ObjectId.isValid(courseId)) {
      throw new BadRequestException('Invalid Course ID');
    }
    const course = await this.courseRepository.findById(courseId);
    if (!course) {
      throw new NotFoundException('Course not found');
    }
    return course;
  }

  /**
   * Get paginated topics for a course with filtering and sorting.
   * Validates course existence before querying.
   * Returns data with pagination metadata and applied filters.
   */
  async getTopicsByCourseId(courseId: string, query: TopicQueryDto) {
    await this.validateCourseExists(courseId);

    const { data, total } = await this.topicRepository.findByCourseId(
      courseId,
      query,
    );
    const page = query.page || 1;
    const limit = query.limit || 20;

    const appliedFilters: Record<string, unknown> = {};
    if (query.search) appliedFilters.search = query.search;

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      appliedFilters,
    };
  }

  async getTopicById(courseId: string, topicId: string) {
    await this.validateCourseExists(courseId);

    if (!Types.ObjectId.isValid(topicId)) {
      throw new BadRequestException('Invalid Topic ID');
    }

    const topic = await this.topicRepository.findById(topicId);
    if (!topic || topic.courseId.toString() !== courseId) {
      throw new NotFoundException('Topic not found');
    }

    return topic;
  }
}
