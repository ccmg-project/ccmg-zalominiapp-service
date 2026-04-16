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
  UseGuards,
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
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
// import { PermissionsGuard } from '../auth/guards/permissions.guard';
// import { RequirePermissions } from '../auth/decorators/permission.decorator';
// import { Permission } from '../auth/enums/permission.enum';
import { ApiResponse } from '../common/response/api-response';
import { PermissionGuard } from 'src/permissions/guards/permissions.guard';
import { Permissions } from 'src/permissions/decorators/permission.decorator';

@ApiTags('Exams')
@ApiBearerAuth()
@Controller('v1')
// @UseGuards(JwtAuthGuard, PermissionsGuard)
export class ExamController {
  constructor(private readonly examService: ExamService) {}

  @Post('exams')
  @HttpCode(HttpStatus.CREATED)
  // @RequirePermissions(Permission.EXAM_CREATE)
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
  //  @RequirePermissions(Permission.EXAM_READ)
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
  @HttpCode(HttpStatus.OK)
  // @RequirePermissions(Permission.EXAM_READ)
  async getMyHistory(@Req() req: any) {
    const userId = req.user.sub;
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
  // @RequirePermissions(Permission.EXAM_READ)
  async getStats(@Req() req: any) {
    const result = await this.examService.getExamStatistics(req.user.sub);
    return ApiResponse.success(
      result,
      'Lấy thống kê thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Post('exams/:examId/submit')
  @HttpCode(HttpStatus.OK)
  // @RequirePermissions(Permission.EXAM_READ)
  async submit(
    @Req() req: any,
    @Param('examId') examId: string,
    @Body() submitExamDto: SubmitExamDto,
  ) {
    const userId = req.user.sub;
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
  // @RequirePermissions(Permission.EXAM_READ)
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
  // @RequirePermissions(Permission.EXAM_READ)
  async getExamHistory(@Req() req: any, @Param('examId') examId: string) {
    const result = await this.examService.getMyHistoryByExam(
      req.user.sub,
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
  @Permissions('exams:update')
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
  // @RequirePermissions(Permission.EXAM_DELETE)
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
  // @RequirePermissions(Permission.EXAM_READ)
  async getHistoryDetail(@Req() req: any, @Param('id') id: string) {
    const result = await this.examService.getHistoryDetail(id, req.user.sub);
    return ApiResponse.success(
      result,
      'Lấy chi tiết lịch sử thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
