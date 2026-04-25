import type { Request } from 'express';
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Query,
  Put,
  Req,
  UseInterceptors,
  HttpStatus,
  HttpCode,
} from '@nestjs/common';
import { CacheInterceptor } from '@nestjs/cache-manager';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SubmitExamDto } from './dto/submit-exam.dto';
import { ExamService } from './services/exam.service';
import { CreateExamDto } from './dto/create-exam.dto';
import { UpdateExamDto } from './dto/update-exam.dto';
import { ExamCategory } from './schemas/exam.schema';
import { ApiResponse } from '../common/response/api-response';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Permissions } from 'src/permissions/decorators/permission.decorator';

@ApiTags('Exams')
@ApiBearerAuth()
@Controller('v1') 
export class ExamController {
  constructor(private readonly examService: ExamService) {}

  @Post('exams')
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:exams')
  async create(@Req() req: Request, @Body() createExamDto: CreateExamDto) {
    const result = await this.examService.create(createExamDto);
    return ApiResponse.success(
      result,
      'Tạo đề thi thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  @Get('exams')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(CacheInterceptor)
  @Permissions('read:exams')
  async findAll(
    @Req() req: Request,
    @Query('category') category?: ExamCategory,
  ) {
    let result;
    if (category) {
      result = await this.examService.findByCategory(category);
    } else {
      result = await this.examService.findAll();
    }
    return ApiResponse.success(
      result,
      'Lấy danh sách đề thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get('users/me/exam-history')
  @Permissions('read:exams')
  @HttpCode(HttpStatus.OK)
  async getMyHistory(@Req() req: Request, @CurrentUser('id') userId: string) {
    const result = await this.examService.getMyHistory(userId);
    return ApiResponse.success(
      result,
      'Lấy lịch sử thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get('exams/statistics')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:exams')
  async getStats(@Req() req: Request, @CurrentUser('id') userId: string) {
    const result = await this.examService.getExamStatistics(userId);
    return ApiResponse.success(
      result,
      'Lấy thống kê thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Post('exams/:examId/submit')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:exams') // Tạm thời chỉ cần quyền đọc đề thi để nộp bài, có thể điều chỉnh sau nếu cần
  async submit(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Param('examId') examId: string,
    @Body() submitExamDto: SubmitExamDto,
  ) {
    const result = await this.examService.submitExam(
      userId,
      examId,
      submitExamDto,
    );
    return ApiResponse.success(
      result,
      'Nộp bài thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get('exams/:id')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(CacheInterceptor)
  @Permissions('read:exams')
  async findOne(@Req() req: Request, @Param('id') id: string) {
    const result = await this.examService.findOne(id);
    return ApiResponse.success(
      result,
      'Lấy thông tin đề thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get('exams/:examId/history')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:exams')
  async getExamHistory(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Param('examId') examId: string,
  ) {
    const result = await this.examService.getMyHistoryByExam(
      userId,
      examId,
    );
    return ApiResponse.success(
      result,
      'Lấy lịch sử của đề thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Put('exams/:id')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:exams')
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() updateExamDto: UpdateExamDto,
  ) {
    const result = await this.examService.update(id, updateExamDto);
    return ApiResponse.success(
      result,
      'Cập nhật đề thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Delete('exams/:id')
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:exams')
  async remove(@Req() req: Request, @Param('id') id: string) {
    const result = await this.examService.remove(id);
    return ApiResponse.success(
      result,
      'Xóa đề thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get('exams/history/:id')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:exams')
  async getHistoryDetail(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ) {
    const result = await this.examService.getHistoryDetail(id, userId);
    return ApiResponse.success(
      result,
      'Lấy chi tiết lịch sử thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
