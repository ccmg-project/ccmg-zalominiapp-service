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
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ApiResponse } from '../../common/response/api-response';
import { CreateCustomExamDto } from './dto/create-custom-exam.dto';
import { UpdateCustomExamDto } from './dto/update-custom-exam.dto';
import { CustomExamService } from './services/custom-exam.service';
import { Permissions } from 'src/modules/permissions/decorators/permission.decorator';

@ApiTags('Custom Exams')
@ApiBearerAuth()
@Controller('v1/custom-exams')
export class CustomExamsController {
  constructor(private readonly customExamService: CustomExamService) { }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:custom-exams')
  @ApiOperation({ summary: 'Tạo đề thi tùy chỉnh cho người dùng hiện tại' })
  async create(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateCustomExamDto,
  ) {
    const result = await this.customExamService.create(userId, dto);
    return ApiResponse.success(
      result,
      'Tạo đề thi tùy chỉnh thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  @Permissions('read:custom-exams')
  @ApiOperation({ summary: 'Lấy danh sách đề thi tùy chỉnh của tôi' })
  async findMine(@Req() req: Request, @CurrentUser('id') userId: string) {
    const result = await this.customExamService.findMine(userId);
    return ApiResponse.success(
      result,
      'Lấy danh sách đề thi tùy chỉnh thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:custom-exams')
  @ApiOperation({ summary: 'Lấy chi tiết đề thi tùy chỉnh của tôi' })
  async findOne(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ) {
    const result = await this.customExamService.findOne(userId, id);
    return ApiResponse.success(
      result,
      'Lấy chi tiết đề thi tùy chỉnh thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:custom-exams')
  @ApiOperation({ summary: 'Cập nhật thông tin đề thi tùy chỉnh' })
  async update(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: UpdateCustomExamDto,
  ) {
    const result = await this.customExamService.update(userId, id, dto);
    return ApiResponse.success(
      result,
      'Cập nhật đề thi tùy chỉnh thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:custom-exams')
  @ApiOperation({ summary: 'Xóa đề thi tùy chỉnh của tôi' })
  async remove(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ) {
    await this.customExamService.remove(userId, id);
    return ApiResponse.success(
      null,
      'Xóa đề thi tùy chỉnh thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
