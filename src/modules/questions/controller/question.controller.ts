import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseFilePipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
  MaxFileSizeValidator,
  FileTypeValidator,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CacheInterceptor } from '@nestjs/cache-manager';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { ApiResponse } from '../../../common/response/api-response';
import { buildCurrentUserEditorInfo } from '../../../common/utils/current-user-editor.util';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { UserDto } from '../../auth/interfaces/auth.interface';
import { buildApprovalActor } from '../../approval/utils/approval-actor.util';
import { Permissions } from '../../permissions/decorators/permission.decorator';
import { CreateQuestionDto } from '../dto/request/create-question.request.dto';
import { CheckDuplicateQuestionRequestDto } from '../dto/request/check-duplicate-question.request.dto';
import { GetQuestionsQueryDto } from '../dto/request/get-questions-query.request.dto';
import {
  BulkDeleteQuestionRequestDto,
  BulkUpdateQuestionStatusRequestDto,
  BulkUpdateQuestionTopicRequestDto,
} from '../dto/request/question-admin.request.dto';
import {
  CommitQuestionVoiceTtsJobRequestDto,
  CreateQuestionVoiceTtsJobRequestDto,
  UploadQuestionVoiceFileRequestDto,
} from '../dto/request/question-voice.request.dto';
import { UpdateQuestionDto } from '../dto/request/update-question.request.dto';
import { QuestionAdminService } from '../services/question-admin.service';
import { QuestionImportExportService } from '../services/question-import-export.service';
import { QuestionService } from '../services/question.service';
import { QuestionVoiceService } from '../services/question-voice.service';

const MAX_AUDIO_FILE_SIZE = 20 * 1024 * 1024;
const ACCEPTED_AUDIO_TYPES =
  /(audio\/mpeg|audio\/mp3|audio\/wav|audio\/x-wav|audio\/aac|audio\/ogg|audio\/mp4)/;

@ApiTags('Questions')
@ApiBearerAuth()
@Controller('v1/questions')
export class QuestionController {
  constructor(
    private readonly questionService: QuestionService,
    private readonly questionAdminService: QuestionAdminService,
    private readonly questionVoiceService: QuestionVoiceService,
    private readonly questionImportExportService: QuestionImportExportService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:questions')
  @ApiOperation({ summary: 'Tạo câu hỏi mới' })
  @ApiCreatedResponse({ description: 'Câu hỏi đã được tạo thành công' })
  @ApiBody({ type: CreateQuestionDto })
  async create(
    @Req() req: Request,
    @Body() createQuestionDto: CreateQuestionDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.questionService.create(
      createQuestionDto,
      buildApprovalActor(user),
      buildCurrentUserEditorInfo(user),
    );
    return ApiResponse.success(
      result,
      'Tạo câu hỏi thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  @Post('check-duplicate')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:questions')
  @ApiOperation({ summary: 'Kiểm tra trùng câu hỏi theo nội dung và đáp án' })
  @ApiBody({ type: CheckDuplicateQuestionRequestDto })
  async checkDuplicate(
    @Req() req: Request,
    @Body() dto: CheckDuplicateQuestionRequestDto,
  ) {
    const result = await this.questionService.checkDuplicate(dto);
    return ApiResponse.success(
      result,
      'Kiểm tra trùng câu hỏi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get()
  @UseInterceptors(CacheInterceptor)
  @Permissions('read:question-bank')
  @ApiOperation({ summary: 'Lấy danh sách câu hỏi' })
  @ApiOkResponse({ description: 'Lấy danh sách thành công' })
  async findAll(@Req() req: Request, @Query() query: GetQuestionsQueryDto) {
    const result = await this.questionService.findAll(
      {
        category: query.category,
        status: query.status,
        topicNumber: query.topicNumber,
        keyword: query.keyword,
      },
      query.page,
      query.limit,
      query.lang,
    );

    return ApiResponse.success(
      result.data,
      'Lấy danh sách câu hỏi thành công',
      HttpStatus.OK,
      req.url,
      result.meta,
    );
  }

  @Post('topic-number/bulk-update')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:questions')
  @ApiOperation({ summary: 'Cập nhật chuyên đề hàng loạt cho câu hỏi' })
  @ApiBody({ type: BulkUpdateQuestionTopicRequestDto })
  async bulkUpdateTopic(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: BulkUpdateQuestionTopicRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.questionAdminService.bulkUpdateTopic(
      dto,
      buildCurrentUserEditorInfo(user),
      buildApprovalActor(user),
    );
    const statusCode =
      ['async', 'approval'].includes(result.mode)
        ? HttpStatus.ACCEPTED
        : HttpStatus.OK;
    res.status(statusCode);
    return ApiResponse.success(
      result,
      result.mode === 'approval'
        ? 'Đã gửi yêu cầu cập nhật chuyên đề hàng loạt vào hàng chờ duyệt'
        : 'Xử lý cập nhật chuyên đề hàng loạt thành công',
      statusCode,
      req.url,
    );
  }

  @Post('status/bulk-update')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:questions')
  @ApiOperation({ summary: 'Cập nhật trạng thái hàng loạt cho câu hỏi' })
  @ApiBody({ type: BulkUpdateQuestionStatusRequestDto })
  async bulkUpdateStatus(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: BulkUpdateQuestionStatusRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.questionAdminService.bulkUpdateStatus(
      dto,
      buildCurrentUserEditorInfo(user),
      buildApprovalActor(user),
    );
    const statusCode =
      ['async', 'approval'].includes(result.mode)
        ? HttpStatus.ACCEPTED
        : HttpStatus.OK;
    res.status(statusCode);
    return ApiResponse.success(
      result,
      result.mode === 'approval'
        ? 'Đã gửi yêu cầu cập nhật trạng thái hàng loạt vào hàng chờ duyệt'
        : 'Xử lý cập nhật trạng thái hàng loạt thành công',
      statusCode,
      req.url,
    );
  }

  @Post('bulk-delete')
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:questions')
  @ApiOperation({ summary: 'Xóa hàng loạt câu hỏi' })
  @ApiBody({ type: BulkDeleteQuestionRequestDto })
  async bulkDelete(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: BulkDeleteQuestionRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.questionAdminService.bulkDelete(
      dto,
      buildApprovalActor(user),
    );
    const statusCode =
      ['async', 'approval'].includes(result.mode)
        ? HttpStatus.ACCEPTED
        : HttpStatus.OK;
    res.status(statusCode);
    return ApiResponse.success(
      result,
      result.mode === 'approval'
        ? 'Đã gửi yêu cầu xóa hàng loạt câu hỏi vào hàng chờ duyệt'
        : 'Xử lý xóa hàng loạt câu hỏi thành công',
      statusCode,
      req.url,
    );
  }

  @Get('bulk-actions/jobs/:jobId')
  @Permissions('read:question-bank')
  @ApiOperation({ summary: 'Lấy trạng thái job bulk câu hỏi' })
  @ApiParam({ name: 'jobId', description: 'ID job cần polling' })
  async getBulkJobStatus(@Req() req: Request, @Param('jobId') jobId: string) {
    const result = this.questionAdminService.getBulkJobStatus(jobId);
    return ApiResponse.success(
      result,
      'Lấy trạng thái job bulk câu hỏi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get('import/template')
  @Permissions('read:question-bank')
  @ApiOperation({ summary: 'Tải file mẫu import câu hỏi' })
  async downloadImportTemplate(@Res() res: Response) {
    const { fileName, buffer } =
      this.questionImportExportService.generateImportTemplate();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.status(HttpStatus.OK).send(buffer);
  }

  @Get('export')
  @Permissions('read:question-bank')
  @ApiOperation({ summary: 'Export toàn bộ ngân hàng câu hỏi ra Excel' })
  async downloadExportWorkbook(@Res() res: Response) {
    const { fileName, buffer } =
      await this.questionImportExportService.generateExportWorkbook();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.status(HttpStatus.OK).send(buffer);
  }

  @Post('voice/tts/jobs')
  @HttpCode(HttpStatus.ACCEPTED)
  @Permissions('update:questions')
  @ApiOperation({ summary: 'Tạo job chuyển nội dung câu hỏi thành audio' })
  @ApiBody({ type: CreateQuestionVoiceTtsJobRequestDto })
  async createVoiceTtsJob(
    @Req() req: Request,
    @Body() dto: CreateQuestionVoiceTtsJobRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    const editorInfo = buildCurrentUserEditorInfo(user);
    const result = this.questionVoiceService.startGenerateQuestionVoiceJob({
      ...dto,
      requestedBy: editorInfo?.username || editorInfo?.id || '',
    });

    return ApiResponse.success(
      result,
      'Đã tiếp nhận yêu cầu tạo giọng đọc. Hệ thống đang xử lý nền.',
      HttpStatus.ACCEPTED,
      req.url,
    );
  }

  @Get('voice/tts/jobs/:jobId')
  @Permissions('read:question-bank')
  @ApiOperation({ summary: 'Lấy trạng thái job tạo giọng đọc câu hỏi' })
  @ApiParam({ name: 'jobId', description: 'ID job TTS cần polling' })
  async getVoiceTtsJobStatus(
    @Req() req: Request,
    @Param('jobId') jobId: string,
  ) {
    const result =
      this.questionVoiceService.getGenerateQuestionVoiceJobStatus(jobId);
    return ApiResponse.success(
      result,
      'Lấy trạng thái job tạo giọng đọc thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Post('voice/tts/jobs/:jobId/commit')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:questions')
  @ApiOperation({ summary: 'Lưu audio TTS đã tạo lên S3' })
  @ApiParam({ name: 'jobId', description: 'ID job TTS đã hoàn tất' })
  @ApiBody({ type: CommitQuestionVoiceTtsJobRequestDto })
  async commitVoiceTtsJob(
    @Req() req: Request,
    @Param('jobId') jobId: string,
    @Body() dto: CommitQuestionVoiceTtsJobRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    const editorInfo = buildCurrentUserEditorInfo(user);
    const result = await this.questionVoiceService.commitQuestionVoiceFromJob({
      ...dto,
      jobId,
      requestedBy: editorInfo?.username || editorInfo?.id || '',
    });

    return ApiResponse.success(
      result,
      'Đã lưu audio câu hỏi lên S3 thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Post('voice/upload')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:questions')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Upload file audio thủ công cho câu hỏi hoặc đáp án',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['questionId', 'file'],
      properties: {
        questionId: { type: 'string', description: 'ID câu hỏi' },
        targetType: {
          type: 'string',
          enum: ['question', 'option'],
          default: 'question',
        },
        optionId: {
          type: 'string',
          description: 'ID đáp án, bắt buộc khi targetType = option',
        },
        file: {
          type: 'string',
          format: 'binary',
          description: 'File audio mp3/wav/m4a/aac/ogg',
        },
      },
    },
  })
  async uploadVoiceFile(
    @Req() req: Request,
    @Body() dto: UploadQuestionVoiceFileRequestDto,
    @UploadedFile(
      new ParseFilePipe({
        fileIsRequired: true,
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_AUDIO_FILE_SIZE }),
          new FileTypeValidator({ fileType: ACCEPTED_AUDIO_TYPES }),
        ],
      }),
    )
    file: Express.Multer.File,
    @CurrentUser() user?: UserDto,
  ) {
    const editorInfo = buildCurrentUserEditorInfo(user);
    const result = await this.questionVoiceService.uploadQuestionVoiceFile({
      ...dto,
      file,
      requestedBy: editorInfo?.username || editorInfo?.id || '',
    });

    return ApiResponse.success(
      result,
      'Đã upload file audio lên S3 thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get('practice/topic/:topicNumber')
  @UseInterceptors(CacheInterceptor)
  @Permissions('read:questions')
  @ApiOperation({
    summary: 'Lấy danh sách câu hỏi ngẫu nhiên theo chuyên đề để luyện thi',
  })
  @ApiParam({ name: 'topicNumber', description: 'Số chuyên đề' })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Số lượng câu hỏi, mặc định 20',
    type: Number,
  })
  @ApiOkResponse({ description: 'Lấy danh sách thành công' })
  async findRandomByTopic(
    @Req() req: Request,
    @Param('topicNumber') topicNumber: string,
    @Query('limit') limit?: string,
    @Query('lang') lang?: string,
  ) {
    const result = await this.questionService.findRandomByTopicNumber(
      Number(topicNumber),
      limit ? Number(limit) : 20,
      lang,
    );
    return ApiResponse.success(
      result,
      'Lấy danh sách câu hỏi luyện thi theo chuyên đề thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get(':id')
  @UseInterceptors(CacheInterceptor)
  @Permissions('read:questions')
  @ApiOperation({ summary: 'Lấy chi tiết câu hỏi' })
  @ApiParam({ name: 'id', description: 'ID của câu hỏi' })
  @ApiOkResponse({ description: 'Lấy chi tiết thành công' })
  async findOne(
    @Req() req: Request,
    @Param('id') id: string,
    @Query('lang') lang?: string,
  ) {
    const result = await this.questionService.findOneWithPresignedUrl(id, lang);
    return ApiResponse.success(
      result,
      'Lấy chi tiết câu hỏi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Put(':id')
  @Permissions('update:questions')
  @ApiOperation({ summary: 'Cập nhật câu hỏi' })
  @ApiParam({ name: 'id', description: 'ID của câu hỏi' })
  @ApiBody({ type: UpdateQuestionDto })
  @ApiOkResponse({ description: 'Cập nhật thành công' })
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() updateQuestionDto: UpdateQuestionDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.questionService.update(
      id,
      updateQuestionDto,
      buildApprovalActor(user),
      buildCurrentUserEditorInfo(user),
    );
    return ApiResponse.success(
      result,
      'Cập nhật câu hỏi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Delete(':id')
  @Permissions('delete:questions')
  @ApiOperation({ summary: 'Xóa câu hỏi' })
  @ApiParam({ name: 'id', description: 'ID của câu hỏi' })
  @ApiOkResponse({ description: 'Xóa thành công' })
  async remove(
    @Req() req: Request,
    @Param('id') id: string,
    @CurrentUser() user?: UserDto,
  ) {
    await this.questionService.remove(id, buildApprovalActor(user));
    return ApiResponse.success(
      null,
      'Xóa câu hỏi thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
