import type { Request } from 'express';
import {
  BadRequestException,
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
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { extname } from 'path';
import { ApiResponse } from '../../common/response/api-response';
import { Permissions } from '../permissions/decorators/permission.decorator';
import { ConfiguredFileInterceptor } from '../../common/storage/configured-upload.util';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDto } from '../auth/interfaces/auth.interface';
import { buildApprovalActor } from '../approval/utils/approval-actor.util';
import { BulkAutoAnnotateDictionaryRequestDto } from './dto/bulk-auto-annotate-dictionary.request.dto';
import { ConfirmDictionaryImportRequestDto } from './dto/confirm-dictionary-import.request.dto';
import { CreateDictionaryRequestDto } from './dto/create-dictionary.request.dto';
import { QueryDictionaryRequestDto } from './dto/query-dictionary.request.dto';
import { UpdateDictionaryRequestDto } from './dto/update-dictionary.request.dto';
import { DictionaryService } from './services/dictionary.service';

const DEFAULT_DICTIONARY_IMPORT_MAX_SIZE = 20 * 1024 * 1024;
const DICTIONARY_IMPORT_MAX_SIZE_CONFIG =
  'storage.uploadLimits.dictionaryImportMaxSize';
const ALLOWED_EXCEL_EXTENSIONS = new Set([
  '.xlsx',
  '.xls',
  '.xlsm',
  '.xlsb',
  '.csv',
  '.tsv',
  '.ods',
]);
const ALLOWED_EXCEL_MIME_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.ms-excel.sheet.macroenabled.12',
  'application/vnd.ms-excel.sheet.binary.macroenabled.12',
  'application/vnd.oasis.opendocument.spreadsheet',
  'text/csv',
  'text/tab-separated-values',
  'application/csv',
  'text/plain',
  'application/octet-stream',
]);
const DICTIONARY_IMPORT_FORM_SCHEMA = {
  type: 'object',
  required: ['file'],
  properties: {
    file: {
      type: 'string',
      format: 'binary',
      description: 'File Excel/CSV chứa danh sách thuật ngữ cần import.',
    },
    sheetName: {
      type: 'string',
      description:
        'Tên sheet cần quét, bỏ trống để tự nhận diện sheet phù hợp.',
    },
  },
};

@ApiTags('Dictionaries')
@ApiBearerAuth()
@Controller('v1/dictionaries')
export class DictionaryController {
  constructor(private readonly dictionaryService: DictionaryService) {}

  /**
   * Tải file mẫu import từ điển để admin nhập dữ liệu đúng cấu trúc.
   */
  @Get('import/template')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:dictionaries')
  @ApiOperation({ summary: 'Tải file mẫu import từ điển' })
  downloadImportTemplate(@Res() res: Response) {
    const { fileName, buffer } =
      this.dictionaryService.generateImportTemplate();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.status(HttpStatus.OK).send(buffer);
  }

  /**
   * Quét file import và trả preview, chưa ghi dữ liệu vào DB.
   */
  @Post('import')
  @HttpCode(HttpStatus.OK)
  @Permissions('create:dictionaries')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: DICTIONARY_IMPORT_FORM_SCHEMA })
  @UseInterceptors(
    ConfiguredFileInterceptor(
      'file',
      DICTIONARY_IMPORT_MAX_SIZE_CONFIG,
      DEFAULT_DICTIONARY_IMPORT_MAX_SIZE,
    ),
  )
  @ApiOperation({ summary: 'Quét file import từ điển' })
  async previewImport(
    @Req() req: Request,
    @UploadedFile() file: Express.Multer.File,
    @Body('sheetName') sheetName?: string,
  ) {
    this.validateSpreadsheetFile(file);
    const result = await this.dictionaryService.previewImportFromSpreadsheet({
      fileBuffer: file.buffer,
      sheetName,
      sourceFileName: file.originalname,
    });
    return ApiResponse.success(
      result,
      'Quét file import từ điển thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Xác nhận lưu dữ liệu từ phiên preview import đã quét.
   */
  @Post('import/confirm')
  @HttpCode(HttpStatus.OK)
  @Permissions('create:dictionaries')
  @ApiOperation({ summary: 'Xác nhận import từ điển' })
  async confirmImport(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: ConfirmDictionaryImportRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    const approvalActor = this.buildOptionalApprovalActor(user);
    const shouldRunAsync = this.dictionaryService.shouldRunImportConfirmAsync(
      dto.previewId,
      dto.async,
    );
    const result = shouldRunAsync
      ? await this.dictionaryService.startImportConfirmJob(
          dto.previewId,
          approvalActor,
        )
      : await this.dictionaryService.confirmImportFromSpreadsheet(
          dto.previewId,
          approvalActor,
        );
    const statusCode = shouldRunAsync ? HttpStatus.ACCEPTED : HttpStatus.OK;

    res.status(statusCode);
    return ApiResponse.success(
      result,
      shouldRunAsync
        ? 'Đã tạo job xác nhận import từ điển'
        : 'Lưu import từ điển thành công',
      statusCode,
      req.url,
    );
  }

  /**
   * Lấy trạng thái job confirm import để frontend polling khi request được xử lý nền.
   */
  @Get('import/confirm/jobs/:jobId')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:dictionaries')
  @ApiOperation({ summary: 'Lấy trạng thái job xác nhận import từ điển' })
  async getImportConfirmJob(
    @Req() req: Request,
    @Param('jobId') jobId: string,
  ) {
    const result = this.dictionaryService.getImportConfirmJobStatus(jobId);
    return ApiResponse.success(
      result,
      'Lấy trạng thái job xác nhận import từ điển thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Lấy danh sách thuật ngữ cho màn quản trị, hỗ trợ phân trang và tìm kiếm.
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  @Permissions('read:dictionaries')
  @ApiOperation({ summary: 'Lấy danh sách từ điển pháp lý' })
  @ApiOkResponse({ description: 'Lấy danh sách thành công' })
  async findAll(
    @Req() req: Request,
    @Query() query: QueryDictionaryRequestDto,
  ) {
    const result = await this.dictionaryService.findAll(query);
    return ApiResponse.success(
      result.data,
      'Lấy danh sách từ điển thành công',
      HttpStatus.OK,
      req.url,
      result.pagination,
    );
  }

  /**
   * Kiểm tra trùng thuật ngữ trước khi tạo hoặc cập nhật.
   */
  @Get('check-duplicate')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:dictionaries')
  @ApiOperation({ summary: 'Kiểm tra thuật ngữ bị trùng' })
  async checkDuplicate(
    @Req() req: Request,
    @Query('term') term: string,
    @Query('excludeId') excludeId?: string,
  ) {
    const result = await this.dictionaryService.checkDuplicate(term, excludeId);
    return ApiResponse.success(
      result,
      'Kiểm tra trùng thuật ngữ thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Bật/tắt auto annotate cho nhiều thuật ngữ bằng job nền.
   */
  @Post('auto-annotate/bulk')
  @HttpCode(HttpStatus.ACCEPTED)
  @Permissions('update:dictionaries')
  @ApiOperation({ summary: 'Bật/tắt auto annotate theo lô' })
  async bulkAutoAnnotate(
    @Req() req: Request,
    @Body() dto: BulkAutoAnnotateDictionaryRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.dictionaryService.startBulkAutoAnnotateJob(
      dto,
      this.buildOptionalApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Đã tạo job cập nhật auto annotate',
      HttpStatus.ACCEPTED,
      req.url,
    );
  }

  /**
   * Lấy trạng thái job auto annotate để frontend polling tiến độ.
   */
  @Get('auto-annotate/bulk/jobs/:jobId')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:dictionaries')
  @ApiOperation({ summary: 'Lấy trạng thái job auto annotate' })
  async getBulkAutoAnnotateJob(
    @Req() req: Request,
    @Param('jobId') jobId: string,
  ) {
    const result = this.dictionaryService.getBulkAutoAnnotateJobStatus(jobId);
    return ApiResponse.success(
      result,
      'Lấy trạng thái job auto annotate thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Tạo thuật ngữ mới trong từ điển.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:dictionaries')
  @ApiOperation({ summary: 'Tạo thuật ngữ từ điển' })
  async create(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: CreateDictionaryRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.dictionaryService.create(
      dto,
      this.buildOptionalApprovalActor(user),
    );
    const statusCode = this.resolveMutationStatusCode(result, HttpStatus.CREATED);
    res.status(statusCode);
    return ApiResponse.success(
      result,
      statusCode === HttpStatus.ACCEPTED
        ? 'Đã tạo yêu cầu duyệt thuật ngữ từ điển'
        : 'Tạo thuật ngữ từ điển thành công',
      statusCode,
      req.url,
    );
  }

  /**
   * Lấy chi tiết một thuật ngữ theo ID.
   */
  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:dictionaries')
  @ApiOperation({ summary: 'Lấy chi tiết một thuật ngữ từ điển' })
  @ApiOkResponse({ description: 'Lấy chi tiết thành công' })
  async findOne(@Req() req: Request, @Param('id') id: string) {
    const result = await this.dictionaryService.findOne(id);
    return ApiResponse.success(
      result,
      'Lấy chi tiết từ điển thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Cập nhật thuật ngữ và đồng bộ chú thích nếu cần.
   */
  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:dictionaries')
  @ApiOperation({ summary: 'Cập nhật thuật ngữ từ điển' })
  async update(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
    @Body() dto: UpdateDictionaryRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    return this.updateResponse(req, res, id, dto, user);
  }

  /**
   * Hỗ trợ route PUT của admin BE cũ để frontend cũ tiếp tục hoạt động sau merge.
   */
  @Put(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:dictionaries')
  @ApiOperation({ summary: 'Cập nhật thuật ngữ từ điển' })
  async replace(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
    @Body() dto: UpdateDictionaryRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    return this.updateResponse(req, res, id, dto, user);
  }

  /**
   * Xóa thuật ngữ và dọn toàn bộ chú thích liên quan.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:dictionaries')
  @ApiOperation({ summary: 'Xóa thuật ngữ từ điển' })
  async remove(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.dictionaryService.remove(
      id,
      this.buildOptionalApprovalActor(user),
    );
    const statusCode = this.resolveMutationStatusCode(result, HttpStatus.OK);
    res.status(statusCode);
    return ApiResponse.success(
      result,
      statusCode === HttpStatus.ACCEPTED
        ? 'Đã tạo yêu cầu duyệt xóa từ điển'
        : 'Xóa từ điển thành công',
      statusCode,
      req.url,
    );
  }

  /**
   * Kiểm tra file import trước khi đọc buffer để trả lỗi rõ ràng cho người dùng.
   */
  private validateSpreadsheetFile(file?: Express.Multer.File): void {
    if (!file) {
      throw new BadRequestException('Vui lòng chọn file để import.');
    }

    const extension = extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXCEL_EXTENSIONS.has(extension)) {
      throw new BadRequestException(
        `Định dạng file không hợp lệ. Chỉ chấp nhận: ${Array.from(
          ALLOWED_EXCEL_EXTENSIONS,
        ).join(', ')}.`,
      );
    }

    const mimeType = (file.mimetype || '').toLowerCase();
    if (mimeType && !ALLOWED_EXCEL_MIME_TYPES.has(mimeType)) {
      throw new BadRequestException(
        'Loại MIME của file không hợp lệ cho import bảng tính.',
      );
    }
  }

  /**
   * Chuẩn hóa response cập nhật cho cả PATCH và PUT.
   */
  private async updateResponse(
    req: Request,
    res: Response,
    id: string,
    dto: UpdateDictionaryRequestDto,
    user?: UserDto,
  ) {
    const result = await this.dictionaryService.update(
      id,
      dto,
      this.buildOptionalApprovalActor(user),
    );
    const statusCode = this.resolveMutationStatusCode(result, HttpStatus.OK);
    res.status(statusCode);
    return ApiResponse.success(
      result,
      statusCode === HttpStatus.ACCEPTED
        ? 'Đã tạo yêu cầu duyệt cập nhật từ điển'
        : 'Cập nhật từ điển thành công',
      statusCode,
      req.url,
    );
  }

  /**
   * Chuẩn hóa status cho response mutation: approval dùng 202, ghi trực tiếp giữ status gốc.
   */
  private resolveMutationStatusCode(result: unknown, directStatus: HttpStatus) {
    return result &&
      typeof result === 'object' &&
      (result as { mode?: string }).mode === 'approval'
      ? HttpStatus.ACCEPTED
      : directStatus;
  }

  /**
   * Chỉ dựng actor khi JWT có user; service sẽ kiểm tra bắt buộc nếu approval đang bật.
   */
  private buildOptionalApprovalActor(user?: UserDto) {
    return user ? buildApprovalActor(user) : undefined;
  }
}
