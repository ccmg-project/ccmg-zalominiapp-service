import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, SortOrder, Types } from 'mongoose';

import { Course, CourseDocument } from '../schemas/course.schema';
import {
  CourseExamDetailProjection,
  CourseExamProjection,
  ExamRepository,
} from 'src/modules/exams/public-api';
import {
  CourseQuestionProjection,
  QuestionRepository,
} from 'src/modules/questions/public-api';
import { QueryCourseRequestDto } from '../dto/query-course.request.dto';

@Injectable()
export class CourseRepository {
  constructor(
    @InjectModel(Course.name)
    private readonly courseModel: Model<CourseDocument>,
    private readonly examRepository: ExamRepository,
    private readonly questionRepository: QuestionRepository,
  ) {}

  async create(data: Partial<Course>): Promise<CourseDocument> {
    const course = new this.courseModel(data);
    return course.save();
  }

  async findAll(queryDto?: QueryCourseRequestDto): Promise<CourseDocument[]> {
    const filter: Record<string, any> = {};
    const sort: Record<string, SortOrder> = { createdAt: -1 };

    if (queryDto) {
      if (queryDto.ids) {
        const idArray = queryDto.ids.split(',').map((id) => id.trim());
        filter._id = { $in: idArray };
      }

      if (queryDto.sortByCreatedAt) {
        sort.createdAt = queryDto.sortByCreatedAt === 'asc' ? 1 : -1;
      }

      if (queryDto.hasExams === 'true') {
        const coursesWithExams: (string | Types.ObjectId)[] =
          await this.examRepository.findDistinctCourseIds();

        const courseObjectIds = coursesWithExams
          .filter((id): id is string | Types.ObjectId => !!id)
          .map((id) => new Types.ObjectId(id.toString()));

        if (filter._id && filter._id.$in) {
          filter._id.$in = filter._id.$in.filter((id: string) =>
            courseObjectIds.some(
              (cId: Types.ObjectId) => cId.toHexString() === id,
            ),
          );
        } else {
          filter._id = { $in: courseObjectIds };
        }
      }
    }

    return this.courseModel.find(filter).sort(sort).exec();
  }

  async checkCourseHasExams(courseId: string): Promise<boolean> {
    return this.examRepository.existsByCourseId(courseId);
  }

  async getExamsByCourse(courseId: string): Promise<CourseExamProjection[]> {
    return this.examRepository.findByCourseId(courseId);
  }

  async getExamDetails(
    courseId: string,
    examId: string,
  ): Promise<CourseExamDetailProjection | null> {
    return this.examRepository.findByCourseIdAndExamId(courseId, examId);
  }

  async getQuestionsByCourse(
    courseId: string,
  ): Promise<CourseQuestionProjection[]> {
    return this.questionRepository.findByCourseId(courseId);
  }

  async findById(id: string): Promise<CourseDocument | null> {
    return this.courseModel.findById(id).exec();
  }

  async update(
    id: string,
    data: Partial<Course>,
  ): Promise<CourseDocument | null> {
    return this.courseModel.findByIdAndUpdate(id, data, { new: true }).exec();
  }

  async delete(id: string): Promise<CourseDocument | null> {
    return this.courseModel.findByIdAndDelete(id).exec();
  }
}
