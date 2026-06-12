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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { ApiResponse } from '../../common/response/api-response';
import {
  ConfiguredFileInterceptor,
  ConfiguredUploadValidationPipe,
} from '../../common/storage/configured-upload.util';
import { IsPublic } from '../auth/decorators/is-public.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDto } from '../auth/interfaces/auth.interface';
import { buildApprovalActor } from '../approval/utils/approval-actor.util';
import { Permissions } from '../permissions/decorators/permission.decorator';
import { CreateBannerRequestDto } from './dto/create-banner.request.dto';
import {
  QueryActiveBannerRequestDto,
  QueryBannerRequestDto,
} from './dto/query-banner.request.dto';
import { UpdateBannerRequestDto } from './dto/update-banner.request.dto';
import { BannerService } from './services/banner.service';

const DEFAULT_BANNER_IMAGE_MAX_SIZE = 10 * 1024 * 1024;
const BANNER_IMAGE_MAX_SIZE_CONFIG = 'storage.uploadLimits.bannerImageMaxSize';
const ACCEPTED_IMAGE_TYPES = /^image\/(jpeg|png|webp)$/;
const BANNER_IMAGE_TYPE_MESSAGE =
  'Chỉ chấp nhận ảnh banner định dạng jpeg, png hoặc webp.';

const BANNER_CREATE_FORM_SCHEMA = {
  type: 'object',
  required: ['title', 'description', 'linkUrl', 'image'],
  properties: {
    title: { type: 'string' },
    description: { type: 'string' },
    linkUrl: { type: 'string' },
    image: {
      type: 'string',
      format: 'binary',
      description: 'File ảnh banner jpeg, png hoặc webp.',
    },
    status: { type: 'string', enum: ['active', 'inactive'] },
    order: { type: 'number' },
    position: {
      type: 'string',
      enum: ['HOME', 'COURSE_HUB', 'EXAM_HUB', 'POPUP'],
    },
    startDate: { type: 'string', format: 'date-time' },
    endDate: { type: 'string', format: 'date-time', nullable: true },
  },
};

const BANNER_UPDATE_FORM_SCHEMA = {
  type: 'object',
  properties: {
    ...BANNER_CREATE_FORM_SCHEMA.properties,
    imageUrl: {
      type: 'string',
      description: 'URL ảnh mới khi không upload file.',
    },
  },
};

@ApiTags('Banners')
@ApiBearerAuth()
@Controller('v1/banners')
export class BannerController {
  constructor(private readonly bannerService: BannerService) {}

  /**
   * Lấy danh sách banner đang hoạt động cho client.
   */
  @Get('active')
  @IsPublic()
  @HttpCode(HttpStatus.OK)
  async getActiveBanners(
    @Req() req: Request,
    @Query() query: QueryActiveBannerRequestDto,
  ) {
    const result = await this.bannerService.getActiveBanners(query.position);
    return ApiResponse.success(
      result,
      'Lấy danh sách banner thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Kiểm tra trùng tiêu đề banner trước khi tạo hoặc cập nhật.
   */
  @Get('check-duplicate')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:banners')
  @ApiQuery({ name: 'title', required: true })
  @ApiQuery({ name: 'excludeId', required: false })
  async checkDuplicate(
    @Req() req: Request,
    @Query('title') title: string,
    @Query('excludeId') excludeId?: string,
  ) {
    const result = await this.bannerService.checkDuplicateTitle(
      title,
      excludeId,
    );
    return ApiResponse.success(
      result,
      'Kiểm tra trùng tiêu đề banner thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Tạo banner mới với ảnh upload từ multipart form-data.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:banners')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: BANNER_CREATE_FORM_SCHEMA })
  @UseInterceptors(
    ConfiguredFileInterceptor(
      'image',
      BANNER_IMAGE_MAX_SIZE_CONFIG,
      DEFAULT_BANNER_IMAGE_MAX_SIZE,
    ),
  )
  async create(
    @Req() req: Request,
    @Body() dto: CreateBannerRequestDto,
    @UploadedFile(
      ConfiguredUploadValidationPipe({
        fileIsRequired: true,
        maxSizeConfigPath: BANNER_IMAGE_MAX_SIZE_CONFIG,
        fallbackMaxSize: DEFAULT_BANNER_IMAGE_MAX_SIZE,
        fileType: ACCEPTED_IMAGE_TYPES,
        fileTypeMessage: BANNER_IMAGE_TYPE_MESSAGE,
      }),
    )
    file: Express.Multer.File,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.bannerService.createBanner(
      dto,
      file,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Tạo banner thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  /**
   * Lấy toàn bộ banner cho màn quản trị.
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  @Permissions('read:banners')
  async findAll(@Req() req: Request, @Query() query: QueryBannerRequestDto) {
    const result = await this.bannerService.getAllBanners(query);
    return ApiResponse.success(
      result,
      'Lấy danh sách banner thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Lấy chi tiết một banner theo ID cho màn quản trị.
   */
  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:banners')
  async findOne(@Req() req: Request, @Param('id') id: string) {
    const result = await this.bannerService.getBannerById(id);
    return ApiResponse.success(
      result,
      'Lấy thông tin banner thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Cập nhật một phần banner, cho phép thay ảnh bằng file upload mới.
   */
  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:banners')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: BANNER_UPDATE_FORM_SCHEMA })
  @UseInterceptors(
    ConfiguredFileInterceptor(
      'image',
      BANNER_IMAGE_MAX_SIZE_CONFIG,
      DEFAULT_BANNER_IMAGE_MAX_SIZE,
    ),
  )
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateBannerRequestDto,
    @UploadedFile(
      ConfiguredUploadValidationPipe({
        fileIsRequired: false,
        maxSizeConfigPath: BANNER_IMAGE_MAX_SIZE_CONFIG,
        fallbackMaxSize: DEFAULT_BANNER_IMAGE_MAX_SIZE,
        fileType: ACCEPTED_IMAGE_TYPES,
        fileTypeMessage: BANNER_IMAGE_TYPE_MESSAGE,
      }),
    )
    file?: Express.Multer.File,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.bannerService.updateBanner(
      id,
      dto,
      file,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Cập nhật banner thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Cập nhật banner theo kiểu PUT để tương thích màn quản trị cũ.
   */
  @Put(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:banners')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: BANNER_UPDATE_FORM_SCHEMA })
  @UseInterceptors(
    ConfiguredFileInterceptor(
      'image',
      BANNER_IMAGE_MAX_SIZE_CONFIG,
      DEFAULT_BANNER_IMAGE_MAX_SIZE,
    ),
  )
  async replace(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateBannerRequestDto,
    @UploadedFile(
      ConfiguredUploadValidationPipe({
        fileIsRequired: false,
        maxSizeConfigPath: BANNER_IMAGE_MAX_SIZE_CONFIG,
        fallbackMaxSize: DEFAULT_BANNER_IMAGE_MAX_SIZE,
        fileType: ACCEPTED_IMAGE_TYPES,
        fileTypeMessage: BANNER_IMAGE_TYPE_MESSAGE,
      }),
    )
    file?: Express.Multer.File,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.bannerService.updateBanner(
      id,
      dto,
      file,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Cập nhật banner thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Xóa banner theo ID và dọn file ảnh liên quan.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:banners')
  async remove(
    @Req() req: Request,
    @Param('id') id: string,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.bannerService.deleteBanner(
      id,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result ?? null,
      'Xóa banner thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
