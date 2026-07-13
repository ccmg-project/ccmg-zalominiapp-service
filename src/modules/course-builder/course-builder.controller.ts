import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
  ParseIntPipe,
  DefaultValuePipe,
  Inject,
} from '@nestjs/common';
import { CourseBuilderService } from './course-builder.service';
import {
  CreateCourseBuilderDto,
  UpdateCourseBuilderDto,
  PublishCourseBuilderDto,
  CloneCourseBuilderDto,
} from './dto/course-builder.dto';
import { Permissions } from '../permissions/decorators/permission.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDto } from '../auth/interfaces/auth.interface';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  STORAGE_SERVICE,
  type IStorageService,
} from '../../common/storage/storage.interface';
import { Types } from 'mongoose';
import {
  ConfiguredUploadValidationPipe,
  ConfiguredFileInterceptor,
} from '../../common/storage/configured-upload.util';

@Controller('v1/course-builder')
export class CourseBuilderController {
  constructor(
    private readonly courseBuilderService: CourseBuilderService,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
  ) {}

  @Get('public/:id')
  async getPublicProject(@Param('id') id: string) {
    const data = await this.courseBuilderService.getPublicProject(id);
    return { success: true, message: 'Lấy dữ liệu dự án thành công', data };
  }

  @Permissions('read:course-builder')
  @Get('projects/all')
  async getAllProjects(
    @CurrentUser() user: UserDto,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
  ) {
    const userId = new Types.ObjectId(user.id);
    const userRole = user.roles?.includes('marketing' as any)
      ? 'marketing'
      : 'admin';
    const result = await this.courseBuilderService.getAllProjects(
      userRole,
      userId,
      page,
      limit,
    );
    return { success: true, ...result };
  }

  @Permissions('read:course-builder')
  @Get('projects')
  async getProjects(
    @CurrentUser() user: UserDto,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
  ) {
    const userId = new Types.ObjectId(user.id);
    const result = await this.courseBuilderService.getProjects(
      userId,
      page,
      limit,
    );
    return { success: true, ...result };
  }

  @Permissions('read:course-builder')
  @Get('projects/:id')
  async getProjectDetail(@Param('id') id: string) {
    const data = await this.courseBuilderService.getProjectDetail(id);
    return { success: true, message: 'Get project detail successfully', data };
  }

  @Permissions('create:course-builder')
  @Post('projects')
  async createProject(
    @Body() dto: CreateCourseBuilderDto,
    @CurrentUser() user: UserDto,
  ) {
    const userId = new Types.ObjectId(user.id);
    const data = await this.courseBuilderService.createProject(dto, userId);
    return { success: true, message: 'Create project successfully', data };
  }

  @Permissions('update:course-builder')
  @Put('projects/:id')
  async updateProject(
    @Param('id') id: string,
    @Body() dto: UpdateCourseBuilderDto,
    @CurrentUser() user: UserDto,
  ) {
    const userId = new Types.ObjectId(user.id);
    const data = await this.courseBuilderService.updateProject(id, dto, userId);
    return { success: true, message: 'Update project successfully', data };
  }

  @Permissions('delete:course-builder')
  @Delete('projects/:id')
  async deleteProject(@Param('id') id: string, @CurrentUser() user: UserDto) {
    const userId = new Types.ObjectId(user.id);
    await this.courseBuilderService.deleteProject(id, userId);
    return { success: true, message: 'Delete project successfully' };
  }

  @Permissions('update:course-builder')
  @Post('projects/:id/publish')
  async publishProject(
    @Param('id') id: string,
    @Body() dto: PublishCourseBuilderDto,
  ) {
    const data = await this.courseBuilderService.publishProject(id, dto);
    return { success: true, message: 'Xuất bản thành công!', data };
  }

  @Permissions('create:course-builder')
  @Post('projects/:id/clone')
  async cloneProject(
    @Param('id') id: string,
    @Body() dto: CloneCourseBuilderDto,
    @CurrentUser() user: UserDto,
  ) {
    const userId = new Types.ObjectId(user.id);
    const data = await this.courseBuilderService.cloneProject(id, dto, userId);
    return { success: true, message: 'Clone project thành công', data };
  }

  @Permissions('update:course-builder')
  @Post('upload')
  @UseInterceptors(
    ConfiguredFileInterceptor(
      'file',
      'storage.uploadLimits.defaultMaxSize',
      5 * 1024 * 1024,
    ),
  )
  async uploadFile(
    @UploadedFile(
      ConfiguredUploadValidationPipe({
        fileIsRequired: true,
        maxSizeConfigPath: 'storage.uploadLimits.defaultMaxSize',
        fallbackMaxSize: 5 * 1024 * 1024,
        fileType: /^(image\/jpeg|image\/png|image\/webp|image\/gif)$/,
        fileTypeMessage: 'Chỉ chấp nhận file hình ảnh (jpg, png, webp, gif)',
      }),
    )
    file: Express.Multer.File,
  ) {
    const fileName = `editor-images/course-builder-${Date.now()}-${file.originalname}`;
    const url = await this.storageService.uploadFile(
      file.buffer,
      fileName,
      file.mimetype,
    );
    return { statusCode: 201, success: true, data: { url } };
  }
}
