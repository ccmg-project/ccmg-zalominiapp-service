import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  CourseBuilder,
  CourseBuilderDocument,
} from './schemas/course-builder.schema';

export interface CourseBuilderListResult {
  data: CourseBuilderDocument[];
  total: number;
}

@Injectable()
export class CourseBuilderRepository {
  constructor(
    @InjectModel(CourseBuilder.name)
    private readonly courseBuilderModel: Model<CourseBuilderDocument>,
  ) {}

  async findByCreator(
    userId: Types.ObjectId,
    page: number,
    limit: number,
  ): Promise<CourseBuilderListResult> {
    const skip = (page - 1) * limit;
    const queryBuilder = this.courseBuilderModel.find().where('createdBy').equals(userId);
    const countBuilder = this.courseBuilderModel.countDocuments().where('createdBy').equals(userId);

    const [data, total] = await Promise.all([
      queryBuilder
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('createdBy', 'name email')
        .exec(),
      countBuilder.exec(),
    ]);

    return { data, total };
  }

  async findAllForRole(
    input: {
      userRole: string;
      userId: Types.ObjectId;
      page: number;
      limit: number;
    },
  ): Promise<CourseBuilderListResult> {
    const skip = (input.page - 1) * input.limit;
    const queryBuilder = this.courseBuilderModel.find();
    const countBuilder = this.courseBuilderModel.countDocuments();
    if (input.userRole === 'marketing') {
      queryBuilder.where('createdBy').equals(input.userId);
      countBuilder.where('createdBy').equals(input.userId);
    }

    const [data, total] = await Promise.all([
      queryBuilder
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(input.limit)
        .populate('createdBy', 'name email')
        .populate('parentProject', 'name')
        .exec(),
      countBuilder.exec(),
    ]);

    return { data, total };
  }

  async findDetailById(id: string): Promise<CourseBuilderDocument | null> {
    return this.courseBuilderModel.findById(id).populate('createdBy', 'name').exec();
  }

  async findPublishedByIdOrSubdomain(
    idOrSubdomain: string,
  ): Promise<CourseBuilderDocument | null> {
    const queryBuilder = this.courseBuilderModel.findOne().where('status').equals('published');
    if (Types.ObjectId.isValid(idOrSubdomain)) {
      queryBuilder.where('_id').equals(idOrSubdomain);
    } else {
      queryBuilder.where('subdomain').equals(idOrSubdomain);
    }

    return queryBuilder
      .populate('createdBy', 'name email')
      .exec();
  }

  async findByNameAndCreator(
    name: string,
    userId: Types.ObjectId,
  ): Promise<CourseBuilderDocument | null> {
    return this.courseBuilderModel.findOne().where('name').equals(name).where('createdBy').equals(userId).exec();
  }

  async findBySubdomain(
    subdomain: string | undefined,
    excludeId?: string,
  ): Promise<CourseBuilderDocument | null> {
    const queryBuilder = this.courseBuilderModel.findOne().where('subdomain').equals(subdomain);
    if (excludeId) {
      queryBuilder.where('_id').ne(excludeId);
    }
    return queryBuilder.exec();
  }

  async create(data: Partial<CourseBuilder>): Promise<CourseBuilderDocument> {
    const project = new this.courseBuilderModel(data);
    return project.save();
  }

  async findEditableByIdAndCreator(
    id: string,
    userId: Types.ObjectId,
  ): Promise<CourseBuilderDocument | null> {
    return this.courseBuilderModel.findOne().where('_id').equals(id).where('createdBy').equals(userId).exec();
  }

  async deleteEditableByIdAndCreator(
    id: string,
    userId: Types.ObjectId,
  ): Promise<CourseBuilderDocument | null> {
    return this.courseBuilderModel
      .findOneAndDelete()
      .where('_id').equals(id)
      .where('createdBy').equals(userId)
      .exec();
  }

  async findById(id: string): Promise<CourseBuilderDocument | null> {
    return this.courseBuilderModel.findById(id).exec();
  }

  async save(
    project: CourseBuilderDocument,
  ): Promise<CourseBuilderDocument> {
    return project.save();
  }

  async incrementClonedCount(id: string): Promise<void> {
    await this.courseBuilderModel
      .findByIdAndUpdate(id, { $inc: { clonedCount: 1 } })
      .exec();
  }
}
