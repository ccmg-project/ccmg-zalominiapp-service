import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CourseRepository } from '../repositories/course.repository';
import { Course } from '../schemas/course.schema';
import { QueryCourseRequestDto } from '../dto/query-course.request.dto';
import { Types } from 'mongoose';
import {
  CourseExamDetailProjection,
  CourseExamProjection,
} from 'src/modules/exams/public-api';
import { CourseQuestionProjection } from 'src/modules/questions/public-api';

@Injectable()
export class CourseService {
  constructor(private readonly courseRepository: CourseRepository) { }

  async createCourse(data: Partial<Course>): Promise<Course> {
    return this.courseRepository.create(data);
  }

  async getAllCourses(query?: QueryCourseRequestDto): Promise<Course[]> {
    return this.courseRepository.findAll(query);
  }

  async checkCourseHasExams(courseId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(courseId)) {
      throw new BadRequestException('ID khóa học không hợp lệ');
    }
    return this.courseRepository.checkCourseHasExams(courseId);
  }

  async getExamsByCourse(courseId: string): Promise<CourseExamProjection[]> {
    if (!Types.ObjectId.isValid(courseId)) {
      throw new BadRequestException('ID khóa học không hợp lệ');
    }
    // Kiểm tra sự tồn tại của khóa học
    const course = await this.courseRepository.findById(courseId);
    if (!course) {
      throw new NotFoundException('Không tìm thấy khóa học');
    }
    return this.courseRepository.getExamsByCourse(courseId);
  }

  async getExamDetails(
    courseId: string,
    examId: string,
  ): Promise<CourseExamDetailProjection> {
    if (!Types.ObjectId.isValid(courseId)) {
      throw new BadRequestException('ID khóa học không hợp lệ');
    }
    if (!Types.ObjectId.isValid(examId)) {
      throw new BadRequestException('ID bài thi không hợp lệ');
    }
    const exam = await this.courseRepository.getExamDetails(courseId, examId);
    if (!exam) {
      throw new NotFoundException('Không tìm thấy bài thi trong khóa học này');
    }
    return exam;
  }

  async getQuestionsByCourse(
    courseId: string,
  ): Promise<CourseQuestionProjection[]> {
    if (!Types.ObjectId.isValid(courseId)) {
      throw new BadRequestException('ID khóa học không hợp lệ');
    }
    const course = await this.courseRepository.findById(courseId);
    if (!course) {
      throw new NotFoundException('Không tìm thấy khóa học');
    }
    return this.courseRepository.getQuestionsByCourse(courseId);
  }

  async getCourseById(id: string): Promise<Course> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID khóa học không hợp lệ');
    }
    const course = await this.courseRepository.findById(id);

    if (!course) {
      throw new NotFoundException('Không tìm thấy khóa học');
    }

    return course;
  }
  async updateCourse(id: string, data: Partial<Course>): Promise<Course> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID khóa học không hợp lệ');
    }
    const updated = await this.courseRepository.update(id, data);

    if (!updated) {
      throw new NotFoundException('Không tìm thấy khóa học');
    }

    return updated;
  }

  async deleteCourse(id: string): Promise<void> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID khóa học không hợp lệ');
    }
    const deleted = await this.courseRepository.delete(id);

    if (!deleted) {
      throw new NotFoundException('Không tìm thấy khóa học');
    }
  }
}
