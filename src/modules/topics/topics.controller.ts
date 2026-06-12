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
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDto } from '../auth/interfaces/auth.interface';
import { buildApprovalActor } from '../approval/utils/approval-actor.util';
import { Permissions } from '../permissions/decorators/permission.decorator';
import { CheckTopicDuplicateRequestDto } from './dto/request/check-topic-duplicate.request.dto';
import { CreateTopicRequestDto } from './dto/request/create-topic.request.dto';
import { TopicQueryRequestDto } from './dto/request/topic-query.request.dto';
import { UpdateTopicRequestDto } from './dto/request/update-topic.request.dto';
import { TopicService } from './services/topic.service';

@ApiTags('Topics')
@ApiBearerAuth()
@Controller('v1/categories/:category/topics')
export class TopicController {
  constructor(private readonly topicService: TopicService) {}

  /**
   * Lấy danh sách chủ đề theo category, phục vụ trang quản trị học liệu.
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  @Permissions('read:topics')
  @ApiOperation({ summary: 'Lấy danh sách chủ đề theo category' })
  @ApiParam({ name: 'category', description: 'Nhóm nội dung', example: 'CO_SO' })
  async getTopics(
    @Req() req: Request,
    @Param('category') category: string,
    @Query() query: TopicQueryRequestDto,
  ) {
    const result = await this.topicService.findTopicsByCategory(
      category,
      query,
    );
    return ApiResponse.success(
      result,
      'Lấy danh sách chủ đề thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Kiểm tra trùng tên chủ đề trong cùng category trước khi tạo hoặc cập nhật.
   */
  @Get('check-duplicate')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:topics')
  @ApiOperation({ summary: 'Kiểm tra tên chủ đề bị trùng' })
  async checkDuplicate(
    @Req() req: Request,
    @Param('category') category: string,
    @Query() query: CheckTopicDuplicateRequestDto,
  ) {
    const result = await this.topicService.checkDuplicateTopicName(
      category,
      query,
    );
    return ApiResponse.success(
      result,
      'Kiểm tra tên chủ đề thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Lấy chi tiết một chủ đề theo ID.
   */
  @Get(':topicId')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:topics')
  @ApiOperation({ summary: 'Lấy chi tiết chủ đề' })
  async getTopicById(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('topicId') topicId: string,
  ) {
    const result = await this.topicService.findTopicById(category, topicId);
    return ApiResponse.success(
      result,
      'Lấy thông tin chủ đề thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Tạo chủ đề mới trong category.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:topics')
  @ApiOperation({ summary: 'Tạo chủ đề mới' })
  async create(
    @Req() req: Request,
    @Param('category') category: string,
    @Body() dto: CreateTopicRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.topicService.createTopic(
      category,
      dto,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Tạo chủ đề thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  /**
   * Cập nhật một phần thông tin chủ đề.
   */
  @Patch(':topicId')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:topics')
  @ApiOperation({ summary: 'Cập nhật chủ đề' })
  async update(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('topicId') topicId: string,
    @Body() dto: UpdateTopicRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    return this.updateResponse(req, category, topicId, dto, user);
  }

  /**
   * Hỗ trợ PUT cho các client quản trị đang dùng semantics cập nhật đầy đủ.
   */
  @Put(':topicId')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:topics')
  @ApiOperation({ summary: 'Cập nhật chủ đề' })
  async replace(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('topicId') topicId: string,
    @Body() dto: UpdateTopicRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    return this.updateResponse(req, category, topicId, dto, user);
  }

  /**
   * Xóa chủ đề và các bài học con liên quan.
   */
  @Delete(':topicId')
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:topics')
  @ApiOperation({ summary: 'Xóa chủ đề' })
  async remove(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('topicId') topicId: string,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.topicService.deleteTopic(
      category,
      topicId,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Xóa chủ đề thành công',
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
    dto: UpdateTopicRequestDto,
    user?: UserDto,
  ) {
    const result = await this.topicService.updateTopic(
      category,
      topicId,
      dto,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Cập nhật chủ đề thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
