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
import {
  ApiBearerAuth,
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiBadRequestResponse,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { SubmitExamDto } from './dto/submit-exam.dto';
import { ExamService } from './services/exam.service';
import { CreateExamDto } from './dto/create-exam.dto';
import { UpdateExamDto } from './dto/update-exam.dto';
import { ExamCategory, ExamStatus } from './schemas/exam.schema';
import { GetExamsQueryDto } from './dto/get-exams-query.dto';
import { ApiResponse } from '../../common/response/api-response';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Permissions } from 'src/modules/permissions/decorators/permission.decorator';

@ApiTags('Exams')
@ApiBearerAuth()
@Controller('v1')
export class ExamController {
  constructor(private readonly examService: ExamService) { }

  // =====================================================
  // EXAM MANAGEMENT
  // =====================================================

  @Post('exams')
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:exams')
  @ApiOperation({ summary: 'Tạo đề thi mới' })
  @ApiCreatedResponse({
    description: 'Tạo đề thi thành công',
    schema: {
      example: {
        statusCode: 201,
        success: true,
        data: {
          id: '6624a5b2e4b0a1a2b3c4d5e6',
          name: 'Đề thi mẫu',
          category: 'CO_SO',
          time: 45,
        },
        message: 'Tạo đề thi thành công',
        timestamp: '2026-04-21T07:00:00.000Z',
        path: '/v1/exams',
      },
    },
  })
  async create(@Req() req: Request, @Body() createExamDto: CreateExamDto) {
    const result = await this.examService.createExam(createExamDto);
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
  @ApiOperation({ summary: 'Lấy danh sách đề thi' })
  async findAll(@Req() req: Request, @Query() query: GetExamsQueryDto) {
    const { category, status } = query;
    let result;
    if (category) {
      result = await this.examService.getExamsByCategory(category, status);
    } else {
      result = await this.examService.getAllExams(category, status);
    }
    return ApiResponse.success(
      result,
      'Lấy danh sách đề thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get('exams/statistics')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:exams')
  @ApiOperation({ summary: 'Lấy thống kê kết quả thi của người dùng' })
  @ApiOkResponse({
    description: 'Lấy thống kê thi thành công',
    schema: {
      example: {
        statusCode: 200,
        success: true,
        data: {
          totalExams: 15,
          averageScore: 85.5,
          passRate: 90,
        },
        message: 'Lấy thống kê thi thành công',
        timestamp: '2026-04-21T07:00:00.000Z',
        path: '/v1/exams/statistics',
      },
    },
  })
  async getStats(@Req() req: Request, @CurrentUser('id') userId: string) {
    const result = await this.examService.getExamStatistics(userId);
    return ApiResponse.success(
      result,
      'Lấy thống kê thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get('exams/history/:id')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:exams')
  @ApiOperation({ summary: 'Lấy chi tiết một bản ghi lịch sử thi' })
  @ApiParam({ name: 'id', description: 'ID của bản ghi lịch sử' })
  @ApiOkResponse({ description: 'Lấy chi tiết lịch sử thi thành công' })
  async getHistoryDetail(@Req() req: Request, @CurrentUser('id') userId: string, @Param('id') id: string) {
    const result = await this.examService.getHistoryDetail(id, userId);
    return ApiResponse.success(
      result,
      'Lấy chi tiết lịch sử thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get('admin/exams/history/:id')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:admin-exam-histories')
  @ApiOperation({ summary: 'Admin lấy chi tiết một bản ghi lịch sử thi' })
  @ApiParam({ name: 'id', description: 'ID của bản ghi lịch sử' })
  @ApiOkResponse({ description: 'Admin lấy chi tiết lịch sử thi thành công' })
  async getHistoryDetailForAdmin(@Req() req: Request, @Param('id') id: string) {
    const result = await this.examService.getHistoryDetailForAdmin(id);
    return ApiResponse.success(
      result,
      'Admin lấy chi tiết lịch sử thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get('exams/:id')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(CacheInterceptor)
  @Permissions('read:exams')
  @ApiOperation({ summary: 'Lấy chi tiết một đề thi' })
  @ApiParam({ name: 'id', description: 'ID của đề thi' })
  @ApiOkResponse({ description: 'Lấy thông tin đề thi thành công' })
  @ApiNotFoundResponse({ description: 'Không tìm thấy đề thi' })
  async findOne(@Req() req: Request, @Param('id') id: string) {
    const result = await this.examService.getExamById(id);
    return ApiResponse.success(
      result,
      'Lấy thông tin đề thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Put('exams/:id')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:exams')
  @ApiOperation({ summary: 'Cập nhật thông tin đề thi' })
  @ApiOkResponse({ description: 'Cập nhật đề thi thành công' })
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() updateExamDto: UpdateExamDto,
  ) {
    const result = await this.examService.updateExam(id, updateExamDto);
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
  @ApiOperation({ summary: 'Xóa đề thi' })
  @ApiOkResponse({ description: 'Xóa đề thi thành công' })
  async remove(@Req() req: Request, @Param('id') id: string) {
    const result = await this.examService.deleteExam(id);
    return ApiResponse.success(
      result,
      'Xóa đề thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }


  // =====================================================
  // EXAM SUBMISSION & HISTORY
  // =====================================================

  @Post('exams/:examId/submit')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:exams')
  @ApiOperation({ summary: 'Nộp bài thi và tính điểm' })
  @ApiParam({ name: 'examId', description: 'ID của đề thi' })
  @ApiOkResponse({
    description: 'Nộp bài thi thành công',
    schema: {
      example: {
        statusCode: 200,
        success: true,
        data: {
          examId: '6624a5b2...',
          examName: 'Đề thi mẫu',
          score: 80,
          isPassed: true,
          correctCount: 8,
          totalQuestions: 10,
          timeTakenSeconds: 1200,
        },
        message: 'Nộp bài thi thành công',
        timestamp: '2026-04-21T07:00:00.000Z',
        path: '/v1/exams/:examId/submit',
      },
    },
  })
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

  @Get('users/me/exam-history')
  @Permissions('read:exams')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Lấy lịch sử thi của người dùng hiện tại' })
  @ApiOkResponse({ description: 'Lấy lịch sử thi thành công' })
  async getMyHistory(@Req() req: Request, @CurrentUser('id') userId: string) {
    const result = await this.examService.getMyHistory(userId);
    return ApiResponse.success(
      result,
      'Lấy lịch sử thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get('exams/:examId/history')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:exams')
  @ApiOperation({ summary: 'Lấy lịch sử thi của một đề thi cụ thể' })
  @ApiParam({ name: 'examId', description: 'ID của đề thi' })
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

}

