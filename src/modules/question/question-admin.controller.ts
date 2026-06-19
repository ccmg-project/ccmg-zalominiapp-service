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
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { ApiResponse } from '../../common/response/api-response';
import { buildCurrentUserEditorInfo } from '../../common/utils/current-user-editor.util';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDto } from '../auth/interfaces/auth.interface';
import { buildApprovalActor } from '../approval/utils/approval-actor.util';
import { Permissions } from '../permissions/decorators/permission.decorator';
import { CreateQuestionDto } from './dto/request/create-question.request.dto';
import { CheckQuestionExistenceRequestDto } from './dto/request/question-admin.request.dto';
import {
  ConfirmQuestionImportRequestDto,
  PreviewQuestionImportRequestDto,
} from './dto/request/question-import.request.dto';
import { SyncQuestionExamHistoryRequestDto } from './dto/request/question-usage.request.dto';
import { UpdateQuestionDto } from './dto/request/update-question.request.dto';
import { QuestionAdminService } from './services/question-admin.service';
import { QuestionImportExportService } from './services/question-import-export.service';
import { QuestionUsageService } from './services/question-usage.service';

const MAX_EXCEL_FILE_SIZE = 20 * 1024 * 1024;
const ACCEPTED_EXCEL_TYPES =
  /(application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|application\/vnd\.ms-excel|text\/csv|application\/csv)/;

@ApiTags('Questions')
@ApiBearerAuth()
@Controller('v1/categories/:category/questions')
export class QuestionAdminController {
  constructor(
    private readonly questionAdminService: QuestionAdminService,
    private readonly questionImportExportService: QuestionImportExportService,
    private readonly questionUsageService: QuestionUsageService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:questions')
  @ApiOperation({ summary: 'Tạo câu hỏi trong danh mục' })
  @ApiParam({
    name: 'category',
    description: 'Danh mục câu hỏi: CO_SO hoặc CHUYEN_MON',
  })
  @ApiBody({ type: CreateQuestionDto })
  @ApiCreatedResponse({ description: 'Tạo câu hỏi thành công' })
  async createByCategory(
    @Req() req: Request,
    @Param('category') category: string,
    @Body() dto: CreateQuestionDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.questionAdminService.createByCategory(
      category,
      dto,
      buildCurrentUserEditorInfo(user),
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Tạo câu hỏi thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  @Post('check-existence')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:question-bank')
  @ApiOperation({ summary: 'Kiểm tra danh sách câu hỏi đã tồn tại' })
  @ApiParam({
    name: 'category',
    description: 'Danh mục câu hỏi: CO_SO hoặc CHUYEN_MON',
  })
  @ApiBody({ type: CheckQuestionExistenceRequestDto })
  @ApiOkResponse({ description: 'Kiểm tra trùng thành công' })
  async checkExistence(
    @Req() req: Request,
    @Param('category') category: string,
    @Body() dto: CheckQuestionExistenceRequestDto,
  ) {
    const result = await this.questionAdminService.checkExistence(
      category,
      dto,
    );
    return ApiResponse.success(
      result,
      'Kiểm tra câu hỏi tồn tại thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Post('import')
  @HttpCode(HttpStatus.OK)
  @Permissions('create:questions')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Quét file import câu hỏi theo danh mục' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        sheetName: {
          type: 'string',
          description: 'Tên sheet cần đọc, bỏ trống để dùng sheet đầu tiên',
        },
        file: {
          type: 'string',
          format: 'binary',
          description: 'File Excel/CSV import câu hỏi',
        },
      },
    },
  })
  async previewImport(
    @Req() req: Request,
    @Param('category') category: string,
    @Body() dto: PreviewQuestionImportRequestDto,
    @UploadedFile(
      new ParseFilePipe({
        fileIsRequired: true,
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_EXCEL_FILE_SIZE }),
          new FileTypeValidator({ fileType: ACCEPTED_EXCEL_TYPES }),
        ],
      }),
    )
    file: Express.Multer.File,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.questionImportExportService.previewImport({
      category,
      fileBuffer: file.buffer,
      sheetName: dto.sheetName,
      sourceFileName: file.originalname,
      editorInfo: buildCurrentUserEditorInfo(user),
    });
    return ApiResponse.success(
      result,
      'Quét file import thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Post('import/confirm')
  @HttpCode(HttpStatus.OK)
  @Permissions('create:questions')
  @ApiOperation({
    summary: 'Xác nhận lưu các câu hỏi hợp lệ từ preview import',
  })
  @ApiBody({ type: ConfirmQuestionImportRequestDto })
  async confirmImport(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Param('category') category: string,
    @Body() dto: ConfirmQuestionImportRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.questionImportExportService.confirmImport({
      category,
      previewId: dto.previewId,
      async: dto.async,
      editorInfo: buildCurrentUserEditorInfo(user),
      approvalActor: buildApprovalActor(user),
    });
    const statusCode =
      result.mode === 'async' ? HttpStatus.ACCEPTED : HttpStatus.OK;
    res.status(statusCode);
    return ApiResponse.success(
      result,
      result.mode === 'async'
        ? 'Đã nhận yêu cầu xác nhận import. Hệ thống đang xử lý nền.'
        : result.mode === 'approval'
          ? 'Đã gửi các câu hỏi import vào hàng chờ duyệt'
        : 'Lưu câu hỏi import thành công',
      statusCode,
      req.url,
    );
  }

  @Get('import/confirm/jobs/:jobId')
  @Permissions('read:question-bank')
  @ApiOperation({ summary: 'Lấy trạng thái job xác nhận import câu hỏi' })
  async getConfirmImportJobStatus(
    @Req() req: Request,
    @Param('jobId') jobId: string,
  ) {
    const result =
      this.questionImportExportService.getConfirmImportJobStatus(jobId);
    return ApiResponse.success(
      result,
      'Lấy trạng thái xác nhận import thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Put(':questionId')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:questions')
  @ApiOperation({ summary: 'Cập nhật câu hỏi trong danh mục' })
  @ApiParam({
    name: 'category',
    description: 'Danh mục câu hỏi: CO_SO hoặc CHUYEN_MON',
  })
  @ApiParam({ name: 'questionId', description: 'ID câu hỏi' })
  @ApiBody({ type: UpdateQuestionDto })
  @ApiOkResponse({ description: 'Cập nhật câu hỏi thành công' })
  async updateByCategory(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('questionId') questionId: string,
    @Body() dto: UpdateQuestionDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.questionAdminService.updateByCategory(
      category,
      questionId,
      dto,
      buildCurrentUserEditorInfo(user),
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Cập nhật câu hỏi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get(':questionId/usage')
  @Permissions('read:question-bank')
  @ApiOperation({ summary: 'Kiểm tra câu hỏi có đang được bộ đề sử dụng' })
  async checkUsage(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('questionId') questionId: string,
  ) {
    const result = await this.questionUsageService.getExamUsage(
      category,
      questionId,
    );
    return ApiResponse.success(
      result,
      'Lấy thông tin sử dụng câu hỏi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get(':questionId/exam-histories/usage')
  @Permissions('read:question-bank')
  @ApiOperation({ summary: 'Kiểm tra snapshot câu hỏi trong lịch sử thi' })
  async checkExamHistoryUsage(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('questionId') questionId: string,
  ) {
    const result = await this.questionUsageService.getExamHistoryUsage(
      category,
      questionId,
    );
    return ApiResponse.success(
      result,
      'Lấy thông tin sử dụng trong lịch sử thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Post(':questionId/exam-histories/sync')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:questions')
  @ApiOperation({ summary: 'Đồng bộ snapshot câu hỏi vào lịch sử thi' })
  @ApiBody({ type: SyncQuestionExamHistoryRequestDto })
  async syncExamHistories(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Param('category') category: string,
    @Param('questionId') questionId: string,
    @Body() dto: SyncQuestionExamHistoryRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.questionUsageService.syncExamHistories({
      category,
      questionId,
      async: dto.async,
      approvalActor: buildApprovalActor(user),
    });
    const statusCode =
      ['async', 'approval'].includes(result.mode)
        ? HttpStatus.ACCEPTED
        : HttpStatus.OK;
    res.status(statusCode);
    return ApiResponse.success(
      result,
      result.mode === 'approval'
        ? 'Đã gửi yêu cầu đồng bộ lịch sử thi vào hàng chờ duyệt'
        : result.mode === 'async'
          ? 'Đã nhận yêu cầu đồng bộ lịch sử thi. Hệ thống đang xử lý nền.'
          : 'Đồng bộ snapshot câu hỏi vào lịch sử thi thành công',
      statusCode,
      req.url,
    );
  }

  @Get(':questionId/exam-histories/sync/jobs/:jobId')
  @Permissions('read:question-bank')
  @ApiOperation({ summary: 'Lấy trạng thái job đồng bộ lịch sử thi' })
  async getSyncExamHistoryJobStatus(
    @Req() req: Request,
    @Param('jobId') jobId: string,
  ) {
    const result = this.questionUsageService.getSyncJobStatus(jobId);
    return ApiResponse.success(
      result,
      'Lấy trạng thái đồng bộ lịch sử thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Delete(':questionId')
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:questions')
  @ApiOperation({ summary: 'Xóa câu hỏi trong danh mục' })
  @ApiParam({
    name: 'category',
    description: 'Danh mục câu hỏi: CO_SO hoặc CHUYEN_MON',
  })
  @ApiParam({ name: 'questionId', description: 'ID câu hỏi' })
  @ApiOkResponse({ description: 'Xóa câu hỏi thành công' })
  async deleteByCategory(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('questionId') questionId: string,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.questionAdminService.deleteByCategory(
      category,
      questionId,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Xóa câu hỏi thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
