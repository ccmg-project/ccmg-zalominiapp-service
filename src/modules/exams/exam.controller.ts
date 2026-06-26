import { CacheInterceptor } from '@nestjs/cache-manager';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ApiResponse } from '../../common/response/api-response';
import { buildApprovalActor } from '../approval/utils/approval-actor.util';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDto } from '../auth/interfaces/auth.interface';
import { Permissions } from '../permissions/decorators/permission.decorator';
import { CreateExamDto } from './dto/create-exam.dto';
import {
  BulkUpdateExamStatusRequestDto,
  CheckDuplicateExamQueryDto,
  CreateMultipleChoiceExamRequestDto,
  UpdateMultipleChoiceExamRequestDto,
} from './dto/exam-admin.request.dto';
import { GetExamsQueryDto } from './dto/get-exams-query.dto';
import { SubmitExamDto } from './dto/submit-exam.dto';
import { UpdateExamDto } from './dto/update-exam.dto';
import { ExamAdminService } from './services/exam-admin.service';
import { ExamService } from './services/exam.service';

@ApiTags('Exams')
@ApiBearerAuth()
@Controller('v1')
export class ExamController {
  constructor(
    private readonly examService: ExamService,
    private readonly examAdminService: ExamAdminService,
  ) {}

  /**
   * Tạo bộ đề theo luồng cũ của BE chủ, giữ lại để không làm vỡ app hiện tại.
   */
  @Post('exams')
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:exams')
  @ApiOperation({ summary: 'Tạo đề thi mới' })
  @ApiCreatedResponse({ description: 'Tạo đề thi thành công' })
  async create(@Req() req: Request, @Body() createExamDto: CreateExamDto) {
    const result = await this.examService.createExam(createExamDto);
    return ApiResponse.success(
      result,
      'Tạo đề thi thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  /**
   * Lấy danh sách đề thi cho app, ưu tiên logic sẵn có của BE chủ.
   */
  @Get('exams')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(CacheInterceptor)
  @Permissions('read:exams')
  @ApiOperation({ summary: 'Lấy danh sách đề thi' })
  async findAll(@Req() req: Request, @Query() query: GetExamsQueryDto) {
    const { category, status } = query;
    const result = category
      ? await this.examService.getExamsByCategory(category, status)
      : await this.examService.getAllExams(category, status);

    return ApiResponse.success(
      result,
      'Lấy danh sách đề thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Kiểm tra trùng tên bộ đề trắc nghiệm trong cùng category.
   */
  @Get('exams/check-duplicate')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:exams')
  @ApiOperation({ summary: 'Kiểm tra trùng tên bộ đề' })
  async checkDuplicate(
    @Req() req: Request,
    @Query() query: CheckDuplicateExamQueryDto,
  ) {
    const result = await this.examAdminService.checkDuplicateName({
      name: query.name,
      category: query.contextId,
      excludeId: query.excludeId,
    });
    return ApiResponse.success(
      result,
      'Kiểm tra trùng tên bộ đề thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Cập nhật trạng thái nhiều bộ đề, có thể chạy nền khi danh sách lớn.
   */
  @Post('exams/status/bulk-update')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:exams')
  @ApiOperation({ summary: 'Cập nhật trạng thái nhiều bộ đề' })
  @ApiBody({ type: BulkUpdateExamStatusRequestDto })
  async bulkUpdateStatus(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: BulkUpdateExamStatusRequestDto,
  ) {
    const result = await this.examAdminService.bulkUpdateStatus(dto);
    const statusCode =
      result.mode === 'async' ? HttpStatus.ACCEPTED : HttpStatus.OK;
    res.status(statusCode);

    return ApiResponse.success(
      result,
      'Xử lý cập nhật trạng thái bộ đề hàng loạt thành công',
      statusCode,
      req.url,
    );
  }

  /**
   * Lấy trạng thái job bulk exam cho frontend polling.
   */
  @Get('exams/bulk-actions/jobs/:jobId')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:exams')
  @ApiOperation({ summary: 'Lấy trạng thái job bulk bộ đề' })
  @ApiParam({ name: 'jobId' })
  async getBulkJobStatus(@Req() req: Request, @Param('jobId') jobId: string) {
    const result = this.examAdminService.getBulkJobStatus(jobId);
    return ApiResponse.success(
      result,
      'Lấy trạng thái job bulk bộ đề thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Lấy thống kê kết quả thi của người dùng hiện tại.
   */
  @Get('exams/statistics')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:exams')
  @ApiOperation({ summary: 'Lấy thống kê kết quả thi của người dùng' })
  @ApiOkResponse({ description: 'Lấy thống kê thi thành công' })
  async getStats(@Req() req: Request, @CurrentUser('id') userId: string) {
    const result = await this.examService.getExamStatistics(userId);
    return ApiResponse.success(
      result,
      'Lấy thống kê thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Lấy chi tiết một bản ghi lịch sử thi của chính người dùng.
   */
  @Get('exams/history/:id')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:exams')
  @ApiOperation({ summary: 'Lấy chi tiết một bản ghi lịch sử thi' })
  @ApiParam({ name: 'id', description: 'ID của bản ghi lịch sử' })
  @ApiOkResponse({ description: 'Lấy chi tiết lịch sử thi thành công' })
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

  /**
   * Admin xem chi tiết một bản ghi lịch sử thi bất kỳ.
   */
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

  /**
   * Lấy danh sách đề trắc nghiệm theo category cho màn quản trị.
   */
  @Get('categories/:category/exams')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:exams')
  @ApiOperation({ summary: 'Lấy danh sách đề trắc nghiệm theo danh mục' })
  async listMultipleChoiceExams(
    @Req() req: Request,
    @Param('category') category: string,
  ) {
    const result =
      await this.examAdminService.listMultipleChoiceExams(category);
    return ApiResponse.success(
      result,
      'Lấy danh sách đề trắc nghiệm thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Random danh sách câu hỏi theo công thức phân bổ chuyên đề.
   */
  @Get('categories/:category/exams/random-questions')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:exams')
  @ApiOperation({ summary: 'Random câu hỏi đề trắc nghiệm theo công thức' })
  async randomMultipleChoiceQuestions(
    @Req() req: Request,
    @Param('category') category: string,
  ) {
    const result =
      await this.examAdminService.randomMultipleChoiceQuestions(category);
    return ApiResponse.success(
      result,
      'Random câu hỏi đề trắc nghiệm thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Lấy chi tiết đề trắc nghiệm trong đúng category.
   */
  @Get('categories/:category/exams/:examId')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:exams')
  @ApiOperation({ summary: 'Lấy chi tiết đề trắc nghiệm' })
  async getMultipleChoiceExam(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('examId') examId: string,
  ) {
    const result = await this.examAdminService.getMultipleChoiceExam(
      category,
      examId,
    );
    return ApiResponse.success(
      result,
      'Lấy chi tiết đề trắc nghiệm thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Tạo đề trắc nghiệm theo category route để áp dụng đúng rule quản trị.
   */
  @Post('categories/:category/exams')
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:exams')
  @ApiOperation({ summary: 'Tạo đề trắc nghiệm' })
  @ApiBody({ type: CreateMultipleChoiceExamRequestDto })
  async createMultipleChoiceExam(
    @Req() req: Request,
    @CurrentUser() user: UserDto,
    @Param('category') category: string,
    @Body() dto: CreateMultipleChoiceExamRequestDto,
  ) {
    const result = await this.examAdminService.createMultipleChoiceExam(
      category,
      dto,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Tạo đề trắc nghiệm thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  /**
   * Cập nhật đề trắc nghiệm theo category route.
   */
  @Put('categories/:category/exams/:examId')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:exams')
  @ApiOperation({ summary: 'Cập nhật đề trắc nghiệm' })
  @ApiBody({ type: UpdateMultipleChoiceExamRequestDto })
  async updateMultipleChoiceExam(
    @Req() req: Request,
    @CurrentUser() user: UserDto,
    @Param('category') category: string,
    @Param('examId') examId: string,
    @Body() dto: UpdateMultipleChoiceExamRequestDto,
  ) {
    const result = await this.examAdminService.updateMultipleChoiceExam(
      category,
      examId,
      dto,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Cập nhật đề trắc nghiệm thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Xóa đề trắc nghiệm theo category route.
   */
  @Delete('categories/:category/exams/:examId')
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:exams')
  @ApiOperation({ summary: 'Xóa đề trắc nghiệm' })
  async deleteMultipleChoiceExam(
    @Req() req: Request,
    @CurrentUser() user: UserDto,
    @Param('category') category: string,
    @Param('examId') examId: string,
  ) {
    const result = await this.examAdminService.deleteMultipleChoiceExam(
      category,
      examId,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Xóa đề trắc nghiệm thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Lấy chi tiết một đề thi theo luồng app hiện tại.
   */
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

  /**
   * Cập nhật đề thi theo luồng cũ của BE chủ.
   */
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

  /**
   * Xóa đề thi theo luồng cũ của BE chủ.
   */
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

  /**
   * Nộp bài thi và lưu snapshot câu hỏi vào lịch sử thi.
   */
  @Post('exams/:examId/submit')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:exams')
  @ApiOperation({ summary: 'Nộp bài thi và tính điểm' })
  @ApiParam({ name: 'examId', description: 'ID của đề thi' })
  @ApiOkResponse({ description: 'Nộp bài thi thành công' })
  async submit(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Param('examId') examId: string,
    @Body() submitExamDto: SubmitExamDto,
    @Query('lang') lang?: string,
  ) {
    const result = await this.examService.submitExam(
      userId,
      examId,
      submitExamDto,
      lang,
    );
    return ApiResponse.success(
      result,
      'Nộp bài thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Lấy lịch sử thi của người dùng hiện tại.
   */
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

  /**
   * Lấy lịch sử thi của một đề cụ thể theo người dùng hiện tại.
   */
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
    const result = await this.examService.getMyHistoryByExam(userId, examId);
    return ApiResponse.success(
      result,
      'Lấy lịch sử của đề thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
