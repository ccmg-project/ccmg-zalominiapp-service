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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponse } from '../../common/response/api-response';
import { Permissions } from '../permissions/decorators/permission.decorator';
import { CreateTtsAbbreviationRequestDto } from './dto/create-tts-abbreviation.request.dto';
import { QueryTtsAbbreviationRequestDto } from './dto/query-tts-abbreviation.request.dto';
import { UpdateTtsAbbreviationRequestDto } from './dto/update-tts-abbreviation.request.dto';
import { TtsAbbreviationService } from './services/tts-abbreviation.service';

@ApiTags('TTS Abbreviations')
@ApiBearerAuth()
@Controller('v1/tts-abbreviations')
export class TtsAbbreviationsController {
  constructor(
    private readonly ttsAbbreviationService: TtsAbbreviationService,
  ) {}

  /**
   * Lấy danh sách cấu hình viết tắt dùng cho pipeline tạo giọng đọc.
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  @Permissions('read:dictionaries')
  @ApiOperation({ summary: 'Lấy danh sách từ viết tắt TTS' })
  async findAll(
    @Req() req: Request,
    @Query() query: QueryTtsAbbreviationRequestDto,
  ) {
    const result = await this.ttsAbbreviationService.findAll(
      query.includeInactive ?? true,
    );
    return ApiResponse.success(
      result,
      'Lấy danh sách từ viết tắt TTS thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Lấy chi tiết một cấu hình viết tắt theo ID.
   */
  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:dictionaries')
  @ApiOperation({ summary: 'Lấy chi tiết từ viết tắt TTS' })
  async findOne(@Req() req: Request, @Param('id') id: string) {
    const result = await this.ttsAbbreviationService.findOne(id);
    return ApiResponse.success(
      result,
      'Lấy chi tiết từ viết tắt TTS thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Tạo cấu hình viết tắt mới để thay thế text trước khi tạo audio.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:dictionaries')
  @ApiOperation({ summary: 'Tạo từ viết tắt TTS' })
  async create(
    @Req() req: Request,
    @Body() dto: CreateTtsAbbreviationRequestDto,
  ) {
    const result = await this.ttsAbbreviationService.create(dto);
    return ApiResponse.success(
      result,
      'Tạo từ viết tắt TTS thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  /**
   * Cập nhật cấu hình viết tắt hiện có.
   */
  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:dictionaries')
  @ApiOperation({ summary: 'Cập nhật từ viết tắt TTS' })
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateTtsAbbreviationRequestDto,
  ) {
    return this.updateResponse(req, id, dto);
  }

  /**
   * Hỗ trợ route PUT của admin BE cũ để frontend không cần đổi ngay khi merge.
   */
  @Put(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:dictionaries')
  @ApiOperation({ summary: 'Cập nhật từ viết tắt TTS' })
  async replace(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateTtsAbbreviationRequestDto,
  ) {
    return this.updateResponse(req, id, dto);
  }

  /**
   * Xóa cấu hình viết tắt không còn sử dụng.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:dictionaries')
  @ApiOperation({ summary: 'Xóa từ viết tắt TTS' })
  async remove(@Req() req: Request, @Param('id') id: string) {
    const result = await this.ttsAbbreviationService.remove(id);
    return ApiResponse.success(
      result,
      'Xóa từ viết tắt TTS thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Chuẩn hóa response cập nhật cho cả PATCH và PUT.
   */
  private async updateResponse(
    req: Request,
    id: string,
    dto: UpdateTtsAbbreviationRequestDto,
  ) {
    const result = await this.ttsAbbreviationService.update(id, dto);
    return ApiResponse.success(
      result,
      'Cập nhật từ viết tắt TTS thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
