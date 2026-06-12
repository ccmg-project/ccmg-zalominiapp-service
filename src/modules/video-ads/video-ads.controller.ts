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
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { VideoAdsService } from './services/video-ads.service';
import { CreateVideoAdRequestDto } from './dto/create-video-ad.request.dto';
import { UpdateVideoAdRequestDto } from './dto/update-video-ad.request.dto';
import { QueryVideoAdRequestDto } from './dto/query-video-ad.request.dto';
import { VideoAdPosition, VideoAdStatus } from './schemas/video-ad.schema';
import { ApiResponse } from '../../common/response/api-response';
import { IsPublic } from '../auth/decorators/is-public.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDto } from '../auth/interfaces/auth.interface';
import { buildApprovalActor } from '../approval/utils/approval-actor.util';
import { Permissions } from '../permissions/decorators/permission.decorator';
import {
  ConfiguredFileInterceptor,
  ConfiguredUploadValidationPipe,
} from '../../common/storage/configured-upload.util';

const DEFAULT_VIDEO_AD_MAX_SIZE = 200 * 1024 * 1024;
const VIDEO_AD_MAX_SIZE_CONFIG = 'storage.uploadLimits.videoAdMaxSize';
const ACCEPTED_VIDEO_TYPES = /^video\/(mp4|quicktime|webm|x-msvideo|mpeg)$/;
const VIDEO_AD_TYPE_MESSAGE =
  'Chỉ chấp nhận video định dạng mp4, mov, webm, avi hoặc mpeg.';

const VIDEO_AD_CREATE_FORM_SCHEMA = {
  type: 'object',
  required: ['title'],
  properties: {
    video: {
      type: 'string',
      format: 'binary',
      description: 'File video mp4, mov, webm, avi hoặc mpeg.',
    },
    title: { type: 'string' },
    description: { type: 'string' },
    videoUrl: {
      type: 'string',
      description: 'URL video có sẵn khi không upload file.',
    },
    linkUrl: { type: 'string' },
    status: { type: 'string', enum: Object.values(VideoAdStatus) },
    order: { type: 'number' },
    position: { type: 'string', enum: Object.values(VideoAdPosition) },
    startDate: { type: 'string', format: 'date-time' },
    endDate: { type: 'string', format: 'date-time' },
    autoStartExecutedAt: { type: 'string', format: 'date-time' },
    autoEndExecutedAt: { type: 'string', format: 'date-time' },
  },
};

const VIDEO_AD_UPDATE_FORM_SCHEMA = {
  type: 'object',
  properties: VIDEO_AD_CREATE_FORM_SCHEMA.properties,
};

@ApiTags('Video Ads')
@ApiBearerAuth()
@Controller('v1/video-ads')
export class VideoAdsController {
  constructor(private readonly videoAdsService: VideoAdsService) {}

  /**
   * Lấy danh sách video quảng cáo đang hiệu lực cho client.
   */
  @Get('active')
  @IsPublic()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Lấy danh sách video quảng cáo đang hoạt động' })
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
   * Kiểm tra trùng tiêu đề trước khi tạo hoặc cập nhật.
   */
  @Get('check-duplicate')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:video-ads')
  @ApiOperation({ summary: 'Kiểm tra tiêu đề video quảng cáo bị trùng' })
  async checkDuplicate(
    @Req() req: Request,
    @Query('title') title: string,
    @Query('excludeId') excludeId?: string,
  ) {
    const result = await this.videoAdsService.checkDuplicateTitle(
      title,
      excludeId,
    );
    return ApiResponse.success(
      result,
      'Kiểm tra trùng tiêu đề video quảng cáo thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Tạo video quảng cáo, cho phép upload file video hoặc truyền videoUrl có sẵn.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:video-ads')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: VIDEO_AD_CREATE_FORM_SCHEMA })
  @UseInterceptors(
    ConfiguredFileInterceptor(
      'video',
      VIDEO_AD_MAX_SIZE_CONFIG,
      DEFAULT_VIDEO_AD_MAX_SIZE,
    ),
  )
  async create(
    @Req() req: Request,
    @Body() dto: CreateVideoAdRequestDto,
    @UploadedFile(
      ConfiguredUploadValidationPipe({
        fileIsRequired: false,
        maxSizeConfigPath: VIDEO_AD_MAX_SIZE_CONFIG,
        fallbackMaxSize: DEFAULT_VIDEO_AD_MAX_SIZE,
        fileType: ACCEPTED_VIDEO_TYPES,
        fileTypeMessage: VIDEO_AD_TYPE_MESSAGE,
      }),
    )
    file?: Express.Multer.File,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.videoAdsService.create(
      dto,
      file,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Tạo video quảng cáo thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  /**
   * Lấy danh sách video quảng cáo cho màn quản trị.
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  @Permissions('read:video-ads')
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
   * Lấy chi tiết một video quảng cáo theo id.
   */
  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:video-ads')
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
   * Cập nhật video quảng cáo, cho phép thay video bằng file upload mới.
   */
  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:video-ads')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: VIDEO_AD_UPDATE_FORM_SCHEMA })
  @UseInterceptors(
    ConfiguredFileInterceptor(
      'video',
      VIDEO_AD_MAX_SIZE_CONFIG,
      DEFAULT_VIDEO_AD_MAX_SIZE,
    ),
  )
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateVideoAdRequestDto,
    @UploadedFile(
      ConfiguredUploadValidationPipe({
        fileIsRequired: false,
        maxSizeConfigPath: VIDEO_AD_MAX_SIZE_CONFIG,
        fallbackMaxSize: DEFAULT_VIDEO_AD_MAX_SIZE,
        fileType: ACCEPTED_VIDEO_TYPES,
        fileTypeMessage: VIDEO_AD_TYPE_MESSAGE,
      }),
    )
    file?: Express.Multer.File,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.videoAdsService.update(
      id,
      dto,
      file,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Cập nhật video quảng cáo thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Xóa video quảng cáo theo id và dọn file liên quan.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:video-ads')
  async remove(
    @Req() req: Request,
    @Param('id') id: string,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.videoAdsService.remove(
      id,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result ?? null,
      'Xóa video quảng cáo thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
