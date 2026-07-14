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

type CourseBuilderFilter = Record<string, unknown>;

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
    const query: CourseBuilderFilter = { createdBy: userId };

    const [data, total] = await Promise.all([
      this.courseBuilderModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('createdBy', 'name email')
        .exec(),
      this.courseBuilderModel.countDocuments(query).exec(),
    ]);

    return { data, total };
  }

  async findAllForRole(input: {
    userRole: string;
    userId: Types.ObjectId;
    page: number;
    limit: number;
  }): Promise<CourseBuilderListResult> {
    const skip = (input.page - 1) * input.limit;
    const query: CourseBuilderFilter =
      input.userRole === 'marketing' ? { createdBy: input.userId } : {};

    const [data, total] = await Promise.all([
      this.courseBuilderModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(input.limit)
        .populate('createdBy', 'name email')
        .populate('parentProject', 'name')
        .exec(),
      this.courseBuilderModel.countDocuments(query).exec(),
    ]);

    return { data, total };
  }

  async findDetailById(id: string): Promise<CourseBuilderDocument | null> {
    return this.courseBuilderModel
      .findById(id)
      .populate('createdBy', 'name')
      .exec();
  }

  async findPublishedByIdOrSubdomain(
    idOrSubdomain: string,
  ): Promise<CourseBuilderDocument | null> {
    const query: CourseBuilderFilter = { status: 'published' };
    if (Types.ObjectId.isValid(idOrSubdomain)) {
      query._id = idOrSubdomain;
    } else {
      query.subdomain = idOrSubdomain;
    }

    return this.courseBuilderModel
      .findOne(query)
      .populate('createdBy', 'name email')
      .exec();
  }

  async findByNameAndCreator(
    name: string,
    userId: Types.ObjectId,
  ): Promise<CourseBuilderDocument | null> {
    return this.courseBuilderModel
      .findOne({ name, createdBy: userId } as CourseBuilderFilter)
      .exec();
  }

  async findBySubdomain(
    subdomain: string | undefined,
    excludeId?: string,
  ): Promise<CourseBuilderDocument | null> {
    const query: CourseBuilderFilter = { subdomain };
    if (excludeId) {
      query._id = { $ne: excludeId };
    }
    return this.courseBuilderModel.findOne(query).exec();
  }

  async create(data: Partial<CourseBuilder>): Promise<CourseBuilderDocument> {
    const project = new this.courseBuilderModel(data);
    return project.save();
  }

  async findEditableByIdAndCreator(
    id: string,
    userId: Types.ObjectId,
  ): Promise<CourseBuilderDocument | null> {
    return this.courseBuilderModel
      .findOne({ _id: id, createdBy: userId } as CourseBuilderFilter)
      .exec();
  }

  async deleteEditableByIdAndCreator(
    id: string,
    userId: Types.ObjectId,
  ): Promise<CourseBuilderDocument | null> {
    return this.courseBuilderModel
      .findOneAndDelete({ _id: id, createdBy: userId } as CourseBuilderFilter)
      .exec();
  }

  async findById(id: string): Promise<CourseBuilderDocument | null> {
    return this.courseBuilderModel.findById(id).exec();
  }

  async save(project: CourseBuilderDocument): Promise<CourseBuilderDocument> {
    return project.save();
  }

  async incrementClonedCount(id: string): Promise<void> {
    await this.courseBuilderModel
      .findByIdAndUpdate(id, { $inc: { clonedCount: 1 } })
      .exec();
  }
}
