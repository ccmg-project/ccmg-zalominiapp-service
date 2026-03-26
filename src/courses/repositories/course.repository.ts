import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import { Course } from '../schemas/course.schema';
import { CourseDocument } from '../schemas/course.schema';

export type CourseResponse = Course & {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

@Injectable()
export class CourseRepository {
  constructor(
    @InjectModel(Course.name)
    private readonly courseModel: Model<CourseDocument>,
  ) {}

  async create(data: Partial<Course>): Promise<Course> {
    const course = new this.courseModel(data);
    return course.save();
  }

  async findAll(): Promise<CourseResponse[]> {
    return this.courseModel
      .find()
      .sort({ createdAt: -1 })
      .lean<CourseResponse[]>()
      .exec();
  }

  async findById(id: string): Promise<CourseResponse | null> {
    return this.courseModel.findById(id).lean<CourseResponse>().exec();
  }

  async update(id: string, data: Partial<Course>): Promise<Course | null> {
    return this.courseModel.findByIdAndUpdate(id, data, { new: true }).exec();
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.courseModel.findByIdAndDelete(id).exec();
    return !!result;
  }
}
