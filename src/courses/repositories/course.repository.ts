import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, SortOrder, Types } from 'mongoose';

import { Course, CourseDocument } from '../schemas/course.schema';
import { Exam, ExamDocument } from '../../exams/schemas/exam.schema';
import {
  Question,
  QuestionDocument,
} from '../../question/schemas/question.schema';
import { QueryCourseRequestDto } from '../dto/query-course.request.dto';

@Injectable()
export class CourseRepository {
  constructor(
    @InjectModel(Course.name)
    private readonly courseModel: Model<CourseDocument>,
    @InjectModel(Exam.name)
    private readonly examModel: Model<ExamDocument>,
    @InjectModel(Question.name)
    private readonly questionModel: Model<QuestionDocument>,
  ) {}

  async create(data: Partial<Course>): Promise<CourseDocument> {
    const course = new this.courseModel(data);
    return course.save();
  }

  async findAll(
    queryDto?: QueryCourseRequestDto,
  ): Promise<CourseDocument[]> {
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
          await this.examModel.distinct('courseId').exec();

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
    const exam = await this.examModel
      .findOne({ courseId: new Types.ObjectId(courseId) })
      .exec();
    return !!exam;
  }

  async getExamsByCourse(courseId: string): Promise<ExamDocument[]> {
    return this.examModel
      .find({ courseId: new Types.ObjectId(courseId) })
      .exec();
  }

  async getExamDetails(
    courseId: string,
    examId: string,
  ): Promise<ExamDocument | null> {
    return this.examModel
      .findOne({
        _id: new Types.ObjectId(examId),
        courseId: new Types.ObjectId(courseId),
      })
      .populate('questions.questionId')
      .exec();
  }

  async getQuestionsByCourse(courseId: string): Promise<QuestionDocument[]> {
    return this.questionModel
      .find({ courseId: new Types.ObjectId(courseId) })
      .exec();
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
