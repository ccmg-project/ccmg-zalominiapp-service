import type { Request } from 'express';
import {
  Body,
  Controller,
  Delete,
  FileTypeValidator,
  Get,
  HttpCode,
  HttpStatus,
  MaxFileSizeValidator,
  Param,
  ParseFilePipe,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { VideoAdsService } from './services/video-ads.service';
import { CreateVideoAdRequestDto } from './dto/create-video-ad.request.dto';
import { UpdateVideoAdRequestDto } from './dto/update-video-ad.request.dto';
import { QueryVideoAdRequestDto } from './dto/query-video-ad.request.dto';
import { ApiResponse } from '../../common/response/api-response';
import { IsPublic } from '../auth/decorators/is-public.decorator';
import { Permissions } from '../permissions/decorators/permission.decorator';

const MAX_VIDEO_FILE_SIZE = 200 * 1024 * 1024;
const ACCEPTED_VIDEO_TYPES = /^video\/(mp4|quicktime|webm|x-msvideo|mpeg)$/;

@ApiTags('Video Ads')
@ApiBearerAuth()
@Controller('v1/video-ads')
export class VideoAdsController {
  constructor(private readonly videoAdsService: VideoAdsService) {}

  /**
   * Lấy danh sách video ads đang hoạt động cho client.
   */
  @Get('active')
  @IsPublic()
  @HttpCode(HttpStatus.OK)
  async getActive(@Req() req: Request, @Query() query: QueryVideoAdRequestDto) {
    const result = await this.videoAdsService.getActive(query.position);
    return ApiResponse.success(
      result,
      'Lấy danh sách video quảng cáo đang hoạt động thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Tạo video ads, cho phép upload file video hoặc truyền videoUrl có sẵn.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:video_ads')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: CreateVideoAdRequestDto })
  @UseInterceptors(
    FileInterceptor('video', { limits: { fileSize: MAX_VIDEO_FILE_SIZE } }),
  )
  async create(
    @Req() req: Request,
    @Body() dto: CreateVideoAdRequestDto,
    @UploadedFile(
      new ParseFilePipe({
        fileIsRequired: false,
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_VIDEO_FILE_SIZE }),
          new FileTypeValidator({ fileType: ACCEPTED_VIDEO_TYPES }),
        ],
      }),
    )
    file?: Express.Multer.File,
  ) {
    const result = await this.videoAdsService.create(dto, file);
    return ApiResponse.success(
      result,
      'Tạo video quảng cáo thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  /**
   * Lấy danh sách video ads cho màn quản trị.
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  @Permissions('read:video_ads')
  async findAll(@Req() req: Request, @Query() query: QueryVideoAdRequestDto) {
    const result = await this.videoAdsService.findAll(query);
    return ApiResponse.success(
      result,
      'Lấy danh sách video quảng cáo thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Lấy chi tiết một video ads theo id.
   */
  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:video_ads')
  async findOne(@Req() req: Request, @Param('id') id: string) {
    const result = await this.videoAdsService.findOne(id);
    return ApiResponse.success(
      result,
      'Lấy chi tiết video quảng cáo thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Cập nhật video ads, cho phép thay video bằng file upload mới.
   */
  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:video_ads')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: UpdateVideoAdRequestDto })
  @UseInterceptors(
    FileInterceptor('video', { limits: { fileSize: MAX_VIDEO_FILE_SIZE } }),
  )
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateVideoAdRequestDto,
    @UploadedFile(
      new ParseFilePipe({
        fileIsRequired: false,
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_VIDEO_FILE_SIZE }),
          new FileTypeValidator({ fileType: ACCEPTED_VIDEO_TYPES }),
        ],
      }),
    )
    file?: Express.Multer.File,
  ) {
    const result = await this.videoAdsService.update(id, dto, file);
    return ApiResponse.success(
      result,
      'Cập nhật video quảng cáo thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Xóa video ads và để service xử lý cleanup file liên quan.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:video_ads')
  async remove(@Req() req: Request, @Param('id') id: string) {
    await this.videoAdsService.remove(id);
    return ApiResponse.success(
      null,
      'Xóa video quảng cáo thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
