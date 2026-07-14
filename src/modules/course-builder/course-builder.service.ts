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
    // Khởi tạo query để lọc dự án theo ID người tạo
    const queryBuilder = this.courseBuilderModel.find().where('createdBy').equals(userId);
    const countBuilder = this.courseBuilderModel.countDocuments().where('createdBy').equals(userId);
    
    const [projects, total] = await Promise.all([
      queryBuilder
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('createdBy', 'name email'),
      countBuilder,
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
    
    // Khởi tạo query tùy thuộc vào quyền của người dùng (marketing chỉ thấy dự án của họ)
    const queryBuilder = this.courseBuilderModel.find();
    const countBuilder = this.courseBuilderModel.countDocuments();
    if (userRole === 'marketing') {
      queryBuilder.where('createdBy').equals(userId);
      countBuilder.where('createdBy').equals(userId);
    }

    const [projects, total] = await Promise.all([
      queryBuilder
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('createdBy', 'name email')
        .populate('parentProject', 'name'),
      countBuilder,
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
    // Tìm kiếm dự án đã xuất bản theo ID hoặc Subdomain
    const queryBuilder = this.courseBuilderModel.findOne().where('status').equals('published');

    if (Types.ObjectId.isValid(id)) {
      queryBuilder.where('_id').equals(id);
    } else {
      queryBuilder.where('subdomain').equals(id);
    }

    const project = await queryBuilder.populate('createdBy', 'name email');
    if (!project)
      throw new NotFoundException(
        'Không tìm thấy dự án hoặc đường dẫn không tồn tại',
      );
    return project;
  }

  async createProject(dto: CreateCourseBuilderDto, userId: Types.ObjectId) {
    const { name, tag } = dto;
    
    // Kiểm tra xem tên dự án đã tồn tại với người dùng này chưa
    const exists = await this.courseBuilderModel.findOne()
      .where('name').equals(name)
      .where('createdBy').equals(userId);
    if (exists) throw new BadRequestException('Project name already exists');

    const slug = this.slugifyString(name);
    let subdomain: string | undefined = slug;

    // Kiểm tra subdomain đã được sử dụng hay chưa
    const existSubdomain = await this.courseBuilderModel.findOne()
      .where('subdomain').equals(subdomain);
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
    // Tìm dự án theo ID và ID người tạo để đảm bảo quyền chỉnh sửa
    const project = await this.courseBuilderModel.findOne()
      .where('_id').equals(id)
      .where('createdBy').equals(userId);
    if (!project) throw new NotFoundException('Project not found');

    if (dto.name) {
      project.name = dto.name;
      project.slug = this.slugifyString(dto.name);
    }
    
    // Cập nhật các trường thông tin cơ bản nếu có truyền lên
    if (dto.tag !== undefined) project.tag = dto.tag;
    if (dto.status !== undefined) project.status = dto.status;
    if (dto.title !== undefined) project.title = dto.title;
    if (dto.description !== undefined) project.description = dto.description;
    if (dto.thumbnail !== undefined) project.thumbnail = dto.thumbnail;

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
    // Đảm bảo chỉ người tạo mới có quyền xóa dự án
    const project = await this.courseBuilderModel.findOneAndDelete()
      .where('_id').equals(id)
      .where('createdBy').equals(userId);
    if (!project) throw new NotFoundException('Project not found');
    return { success: true };
  }

  async publishProject(id: string, dto: PublishCourseBuilderDto) {
    const project = await this.courseBuilderModel.findById(id);
    if (!project) throw new NotFoundException('Dự án không tồn tại');

    // Kểm tra xem bản nháp có nội dung hay không (đảm bảo chuỗi không rỗng và không phải đối tượng JSON rỗng)
    if (
      !project.draftDesignData ||
      project.draftDesignData.trim() === '' ||
      project.draftDesignData.trim() === '{}'
    ) {
      throw new BadRequestException('Chưa có nội dung thiết kế để xuất bản!');
    }

    if (dto.subdomain !== project.subdomain) {
      // Kiểm tra tên miền phụ mới đã có người dùng khác đăng ký chưa
      const exist = await this.courseBuilderModel.findOne()
        .where('subdomain').equals(dto.subdomain)
        .where('_id').ne(id);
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

    // Hàm kiểm tra chuỗi thiết kế có rỗng hay không để tránh copy dữ liệu rỗng
    const isDesignEmpty = (data: string | undefined | null) =>
      !data || data.trim() === '' || data.trim() === '{}';
      
    // Ưu tiên copy dữ liệu đã xuất bản, nếu chưa xuất bản thì copy bản nháp
    let sourceData = parentProject.publishedDesignData;

    if (isDesignEmpty(sourceData)) sourceData = parentProject.draftDesignData;
    
    if (isDesignEmpty(sourceData))
      throw new BadRequestException('Mẫu này chưa có nội dung thiết kế!');

    // Kiểm tra tên dự án mới đã tồn tại chưa
    const existingProject = await this.courseBuilderModel.findOne()
      .where('name').equals(dto.name)
      .where('createdBy').equals(userId);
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
