import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { LessonRepository } from '../repositories/lesson.repository';
import { TopicRepository } from '../../topics/repositories/topic.repository';
import { CourseRepository } from '../../courses/repositories/course.repository';
import { LessonQueryDto } from '../dto/lesson-query.dto';

@Injectable()
export class LessonService {
  constructor(
    private readonly lessonRepository: LessonRepository,
    private readonly topicRepository: TopicRepository,
    private readonly courseRepository: CourseRepository,
  ) {}

  private async validateCourseAndTopic(courseId: string, topicId: string) {
    if (!Types.ObjectId.isValid(courseId)) {
      throw new BadRequestException('Invalid Course ID');
    }
    if (!Types.ObjectId.isValid(topicId)) {
      throw new BadRequestException('Invalid Topic ID');
    }

    const course = await this.courseRepository.findById(courseId);
    if (!course) {
      throw new NotFoundException('Course not found');
    }

    const topic = await this.topicRepository.findById(topicId);
    if (!topic || topic.courseId.toString() !== courseId) {
      throw new NotFoundException('Topic not found');
    }

    return { course, topic };
  }

  /**
   * Get paginated lessons for a topic with filtering and sorting.
   * Validates course and topic existence before querying.
   * Returns data with pagination metadata and applied filters.
   */
  async getLessonsByTopicId(
    courseId: string,
    topicId: string,
    query: LessonQueryDto,
  ) {
    await this.validateCourseAndTopic(courseId, topicId);

    const { data, total } = await this.lessonRepository.findByTopicId(
      topicId,
      query,
    );
    const page = query.page || 1;
    const limit = query.limit || 20;

    const appliedFilters: Record<string, unknown> = {};
    if (query.search) appliedFilters.search = query.search;
    if (query.hasVideo !== undefined) appliedFilters.hasVideo = query.hasVideo;

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      appliedFilters,
    };
  }
}
