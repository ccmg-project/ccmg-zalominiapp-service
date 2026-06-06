import type { Request } from 'express';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiResponse } from '../../common/response/api-response';
import { Permissions } from '../permissions/decorators/permission.decorator';
import { CreateLessonRequestDto } from './dto/request/create-lesson.request.dto';
import { LessonQueryRequestDto } from './dto/request/lesson-query.request.dto';
import { UpdateLessonRequestDto } from './dto/request/update-lesson.request.dto';
import { LessonService } from './services/lesson.service';

@ApiTags('Lessons')
@ApiBearerAuth()
@Controller('v1/categories/:category/topics/:topicId/lessons')
export class LessonController {
  constructor(private readonly lessonService: LessonService) {}

  /**
   * Lấy danh sách bài học thuộc một chủ đề.
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  @Permissions('read:lessons')
  @ApiOperation({ summary: 'Lấy danh sách bài học theo chủ đề' })
  @ApiParam({ name: 'category', description: 'Nhóm nội dung', example: 'CO_SO' })
  @ApiParam({ name: 'topicId', description: 'ID chủ đề', type: String })
  async getLessons(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('topicId') topicId: string,
    @Query() query: LessonQueryRequestDto,
  ) {
    const result = await this.lessonService.findLessonsByTopicId(
      category,
      topicId,
      query,
    );
    return ApiResponse.success(
      result,
      'Lấy danh sách bài học thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Lấy chi tiết một bài học.
   */
  @Get(':lessonId')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:lessons')
  @ApiOperation({ summary: 'Lấy chi tiết bài học' })
  async getLessonById(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('topicId') topicId: string,
    @Param('lessonId') lessonId: string,
  ) {
    const result = await this.lessonService.findLessonById(
      category,
      topicId,
      lessonId,
    );
    return ApiResponse.success(
      result,
      'Lấy thông tin bài học thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Tạo bài học mới trong chủ đề.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:lessons')
  @ApiOperation({ summary: 'Tạo bài học mới' })
  async create(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('topicId') topicId: string,
    @Body() dto: CreateLessonRequestDto,
  ) {
    const result = await this.lessonService.createLesson(category, topicId, dto);
    return ApiResponse.success(
      result,
      'Tạo bài học thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  /**
   * Cập nhật một phần thông tin bài học.
   */
  @Patch(':lessonId')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:lessons')
  @ApiOperation({ summary: 'Cập nhật bài học' })
  async update(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('topicId') topicId: string,
    @Param('lessonId') lessonId: string,
    @Body() dto: UpdateLessonRequestDto,
  ) {
    return this.updateResponse(req, category, topicId, lessonId, dto);
  }

  /**
   * Hỗ trợ PUT cho các client quản trị đang dùng semantics cập nhật đầy đủ.
   */
  @Put(':lessonId')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:lessons')
  @ApiOperation({ summary: 'Cập nhật bài học' })
  async replace(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('topicId') topicId: string,
    @Param('lessonId') lessonId: string,
    @Body() dto: UpdateLessonRequestDto,
  ) {
    return this.updateResponse(req, category, topicId, lessonId, dto);
  }

  /**
   * Xóa bài học khỏi chủ đề.
   */
  @Delete(':lessonId')
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:lessons')
  @ApiOperation({ summary: 'Xóa bài học' })
  async remove(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('topicId') topicId: string,
    @Param('lessonId') lessonId: string,
  ) {
    const result = await this.lessonService.deleteLesson(
      category,
      topicId,
      lessonId,
    );
    return ApiResponse.success(
      result,
      'Xóa bài học thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Chuẩn hóa response cập nhật cho cả PATCH và PUT.
   */
  private async updateResponse(
    req: Request,
    category: string,
    topicId: string,
    lessonId: string,
    dto: UpdateLessonRequestDto,
  ) {
    const result = await this.lessonService.updateLesson(
      category,
      topicId,
      lessonId,
      dto,
    );
    return ApiResponse.success(
      result,
      'Cập nhật bài học thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
