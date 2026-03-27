import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';

import { Course, CourseDocument } from '../schemas/course.schema';
import { QueryCourseDto } from '../dto/query-course.dto';

@Injectable()
export class CourseRepository {
  constructor(
    @InjectModel(Course.name)
    private readonly courseModel: Model<CourseDocument>,
  ) {}

  async create(data: Partial<Course>): Promise<CourseDocument> {
    const course = new this.courseModel(data);
    return course.save();
  }

  async findAll(queryDto?: QueryCourseDto): Promise<CourseDocument[]> {
    const filter: Record<string, any> = {};
    const sort: any = { createdAt: -1 };

    if (queryDto) {
      if (queryDto.ids) {
        const idArray = queryDto.ids.split(',').map((id) => id.trim());
        filter._id = { $in: idArray };
      }
      
      if (queryDto.sortByCreatedAt) {
        sort.createdAt = queryDto.sortByCreatedAt === 'asc' ? 1 : -1;
      }
    }

    return this.courseModel.find(filter).sort(sort).exec();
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

  async delete(id: string): Promise<any> {
    return this.courseModel.findByIdAndDelete(id).exec();
  }
}
