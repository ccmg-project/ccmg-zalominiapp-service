import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  CourseBuilder,
  CourseBuilderDocument,
} from './schemas/course-builder.schema';
import {
  CreateCourseBuilderDto,
  UpdateCourseBuilderDto,
  PublishCourseBuilderDto,
  CloneCourseBuilderDto,
} from './dto/course-builder.dto';
import slugify from 'slugify';

@Injectable()
export class CourseBuilderService {
  constructor(
    @InjectModel(CourseBuilder.name)
    private courseBuilderModel: Model<CourseBuilderDocument>,
  ) {}

  private slugifyString(text: string): string {
    return slugify(text, { lower: true, strict: true, locale: 'vi' });
  }

  async getProjects(
    userId: Types.ObjectId,
    page: number = 1,
    limit: number = 10,
  ) {
    const skip = (page - 1) * limit;
    const [projects, total] = await Promise.all([
      this.courseBuilderModel
        .find({ createdBy: userId } as any)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('createdBy', 'name email'),
      this.courseBuilderModel.countDocuments({ createdBy: userId } as any),
    ]);

    return {
      data: projects,
      pagination: {
        totalItems: total,
        totalPages: Math.ceil(total / limit),
        currentPage: page,
        pageSize: limit,
      },
    };
  }

  async getAllProjects(
    userRole: string,
    userId: Types.ObjectId,
    page: number = 1,
    limit: number = 10,
  ) {
    const skip = (page - 1) * limit;
    let query: any = {};

    if (userRole === 'marketing') {
      query = { createdBy: userId };
    }

    const [projects, total] = await Promise.all([
      this.courseBuilderModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('createdBy', 'name email')
        .populate('parentProject', 'name'),
      this.courseBuilderModel.countDocuments(query),
    ]);

    return {
      data: projects,
      pagination: {
        totalItems: total,
        totalPages: Math.ceil(total / limit),
        currentPage: page,
        pageSize: limit,
      },
    };
  }

  async getProjectDetail(id: string) {
    const project = await this.courseBuilderModel
      .findById(id)
      .populate('createdBy', 'name');
    if (!project) throw new NotFoundException('Project not found');
    return project;
  }

  async getPublicProject(id: string) {
    const query: any = { status: 'published' };

    if (Types.ObjectId.isValid(id)) {
      query._id = id;
    } else {
      query.subdomain = id;
    }

    const project = await this.courseBuilderModel
      .findOne(query)
      .populate('createdBy', 'name email');
    if (!project)
      throw new NotFoundException(
        'Không tìm thấy dự án hoặc đường dẫn không tồn tại',
      );
    return project;
  }

  async createProject(dto: CreateCourseBuilderDto, userId: Types.ObjectId) {
    const { name, tag } = dto;
    const exists = await this.courseBuilderModel.findOne({
      name,
      createdBy: userId,
    } as any);
    if (exists) throw new BadRequestException('Project name already exists');

    const slug = this.slugifyString(name);
    let subdomain: string | undefined = slug;

    const existSubdomain = await this.courseBuilderModel.findOne({
      subdomain,
    } as any);
    if (existSubdomain) subdomain = undefined;

    const project = new this.courseBuilderModel({
      name,
      tag,
      slug,
      subdomain,
      createdBy: userId,
    });
    return await project.save();
  }

  async updateProject(
    id: string,
    dto: UpdateCourseBuilderDto,
    userId: Types.ObjectId,
  ) {
    const project = await this.courseBuilderModel.findOne({
      _id: id,
      createdBy: userId,
    } as any);
    if (!project) throw new NotFoundException('Project not found');

    if (dto.name) {
      project.name = dto.name;
      project.slug = this.slugifyString(dto.name);
    }
    if (dto.tag !== undefined) project.tag = dto.tag;
    if (dto.status !== undefined) project.status = dto.status;

    if (dto.draftDesignData !== undefined) {
      // TODO: Tích hợp logic dọn dẹp StorageService nếu ảnh bị xóa khỏi draftDesignData
      project.draftDesignData = dto.draftDesignData;
    }
    if (dto.publishedDesignData !== undefined) {
      project.publishedDesignData = dto.publishedDesignData;
    }

    return await project.save();
  }

  async deleteProject(id: string, userId: Types.ObjectId) {
    const project = await this.courseBuilderModel.findOneAndDelete({
      _id: id,
      createdBy: userId,
    } as any);
    if (!project) throw new NotFoundException('Project not found');
    return { success: true };
  }

  async publishProject(id: string, dto: PublishCourseBuilderDto) {
    const project = await this.courseBuilderModel.findById(id);
    if (!project) throw new NotFoundException('Dự án không tồn tại');

    if (
      !project.draftDesignData ||
      Object.keys(project.draftDesignData).length === 0
    ) {
      throw new BadRequestException('Chưa có nội dung thiết kế để xuất bản!');
    }

    if (dto.subdomain !== project.subdomain) {
      const exist = await this.courseBuilderModel.findOne({
        subdomain: dto.subdomain,
        _id: { $ne: id },
      } as any);
      if (exist)
        throw new BadRequestException(
          'Tên miền này đã có người sử dụng, vui lòng chọn tên khác.',
        );
      project.subdomain = dto.subdomain;
    }

    project.publishedDesignData = project.draftDesignData;
    const systemDomain = process.env.MAIN_DOMAIN || 'lvh.me:5173';
    project.liveUrl = `https://${project.subdomain}.${systemDomain}`;
    project.status = 'published';

    await project.save();
    return { liveUrl: project.liveUrl };
  }

  async cloneProject(
    id: string,
    dto: CloneCourseBuilderDto,
    userId: Types.ObjectId,
  ) {
    const parentProject = await this.courseBuilderModel.findById(id);
    if (!parentProject)
      throw new NotFoundException('Không tìm thấy project gốc');

    const isEmpty = (obj: any) =>
      !obj || (typeof obj === 'object' && Object.keys(obj).length === 0);
    let sourceData = parentProject.publishedDesignData;

    if (isEmpty(sourceData)) sourceData = parentProject.draftDesignData;
    if (isEmpty(sourceData))
      throw new BadRequestException('Mẫu này chưa có nội dung thiết kế!');

    const existingProject = await this.courseBuilderModel.findOne({
      name: dto.name,
      createdBy: userId,
    } as any);
    if (existingProject)
      throw new BadRequestException(
        'Tên project đã tồn tại, vui lòng chọn tên khác',
      );

    const slug = this.slugifyString(dto.name);

    const clonedProject = new this.courseBuilderModel({
      name: dto.name,
      slug,
      subdomain: undefined,
      tag: parentProject.tag,
      draftDesignData: sourceData,
      parentProject: parentProject._id,
      requiredVariable: parentProject.requiredVariable,
      createdBy: userId,
      status: 'draft',
      isTemplate: false,
    });

    await clonedProject.save();
    await this.courseBuilderModel.findByIdAndUpdate(id, {
      $inc: { clonedCount: 1 },
    });

    return clonedProject;
  }
}
