import { Injectable, NotFoundException } from '@nestjs/common';
import { CourseRepository } from '../repositories/course.repository';
import { Course } from '../schemas/course.schema';

@Injectable()
export class CourseService {
  constructor(private readonly courseRepository: CourseRepository) {}

  async createCourse(data: Partial<Course>) {
    return this.courseRepository.create(data);
  }

  async getAllCourses() {
    return this.courseRepository.findAll();
  }

  async getCourseById(id: string) {
    const course = await this.courseRepository.findById(id);

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    return course;
  }

  async updateCourse(id: string, data: Partial<Course>) {
    const updatedCourse = await this.courseRepository.update(id, data);

    if (!updatedCourse) {
      throw new NotFoundException('Course not found');
    }

    return updatedCourse;
  }

  async deleteCourse(id: string) {
    const isDeleted = await this.courseRepository.delete(id);

    if (!isDeleted) {
      throw new NotFoundException('Course not found');
    }

    return {
      message: 'Course deleted successfully',
    };
  }
}
