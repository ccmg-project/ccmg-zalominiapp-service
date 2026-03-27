import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CourseRepository } from '../repositories/course.repository';
import { Course } from '../schemas/course.schema';
import { QueryCourseDto } from '../dto/query-course.dto';

@Injectable()
export class CourseService {
  constructor(private readonly courseRepository: CourseRepository) {}

  async createCourse(data: Partial<Course>) {
    if (!data.name) {
      throw new BadRequestException('Course name is required');
    }

    return this.courseRepository.create(data);
  }

  async getAllCourses(query?: QueryCourseDto) {
    const courses = await this.courseRepository.findAll(query);

    return courses;
  }

  async checkCourseHasExams(courseId: string) {
    return this.courseRepository.checkCourseHasExams(courseId);
  }

  async getExamsByCourse(courseId: string) {
    return this.courseRepository.getExamsByCourse(courseId);
  }

  async getExamDetails(courseId: string, examId: string) {
    const exam = await this.courseRepository.getExamDetails(courseId, examId);
    if (!exam) {
      throw new NotFoundException('Exam not found for this course');
    }
    return exam;
  }

  async getQuestionsByCourse(courseId: string) {
    return this.courseRepository.getQuestionsByCourse(courseId);
  }

  async getCourseById(id: string) {
    const course = await this.courseRepository.findById(id);

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    return course;
  }
  async updateCourse(id: string, data: Partial<Course>) {
    const updated = await this.courseRepository.update(id, data);

    if (!updated) {
      throw new NotFoundException('Course not found');
    }

    return updated;
  }

  async deleteCourse(id: string) {
    const deleted = await this.courseRepository.delete(id);

    if (!deleted) {
      throw new NotFoundException('Course not found');
    }

    return { message: 'Course deleted successfully' };
  }
}
