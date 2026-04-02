import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CourseRepository } from '../repositories/course.repository';
import { Course } from '../schemas/course.schema';
import { QueryCourseRequestDto } from '../dto/query-course.request.dto';
import { Exam } from 'src/exams/schemas/exam.schema';
import { Question } from 'src/question/schemas/question.schema';

@Injectable()
export class CourseService {
  constructor(private readonly courseRepository: CourseRepository) {}

  async createCourse(data: Partial<Course>) : Promise<Course> {
    return this.courseRepository.create(data);
  }

  async getAllCourses(
    query?: QueryCourseRequestDto,
  ) : Promise<Course[]> {
    return this.courseRepository.findAll(query);
  }

  async checkCourseHasExams(courseId: string) : Promise<boolean> {
    return this.courseRepository.checkCourseHasExams(courseId);
  }

  async getExamsByCourse(courseId: string) : Promise<Exam[]> {
    return this.courseRepository.getExamsByCourse(courseId);
  }

  async getExamDetails(courseId: string, examId: string) : Promise<Exam> {
    const exam = await this.courseRepository.getExamDetails(courseId, examId);
    if (!exam) {
      throw new NotFoundException('Exam not found for this course');
    }
    return exam;
  }

  async getQuestionsByCourse(courseId: string) : Promise<Question[]> {
    return this.courseRepository.getQuestionsByCourse(courseId);
  }

  async getCourseById(id: string) : Promise<Course> {
    const course = await this.courseRepository.findById(id);

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    return course;
  }
  async updateCourse(id: string, data: Partial<Course>) : Promise<Course> {
    const updated = await this.courseRepository.update(id, data);

    if (!updated) {
      throw new NotFoundException('Course not found');
    }

    return updated;
  }

  async deleteCourse(id: string) : Promise<void> {
    const deleted = await this.courseRepository.delete(id);

    if (!deleted) {
      throw new NotFoundException('Course not found');
    }
  }
}
