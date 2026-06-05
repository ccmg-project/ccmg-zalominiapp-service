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
import { BannerService } from './services/banner.service';
import { CreateBannerRequestDto } from './dto/create-banner.request.dto';
import { UpdateBannerRequestDto } from './dto/update-banner.request.dto';
import { QueryBannerRequestDto } from './dto/query-banner.request.dto';
import { ApiResponse } from '../../common/response/api-response';
import { IsPublic } from '../auth/decorators/is-public.decorator';
import { Permissions } from '../permissions/decorators/permission.decorator';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = /^image\/(jpeg|png|webp)$/;

const BANNER_CREATE_FORM_SCHEMA = {
  type: 'object',
  required: ['image'],
  properties: {
    image: {
      type: 'string',
      format: 'binary',
      description: 'File ảnh banner jpeg, png hoặc webp.',
    },
    title: { type: 'string' },
    status: { type: 'string', enum: ['active', 'inactive'] },
    order: { type: 'number' },
    position: {
      type: 'string',
      enum: ['HOME', 'COURSE_HUB', 'EXAM_HUB', 'POPUP'],
    },
    startDate: { type: 'string', format: 'date-time' },
    endDate: { type: 'string', format: 'date-time' },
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
    @Query() query: QueryBannerRequestDto,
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
   * Tạo banner mới với ảnh upload từ multipart form-data.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:banners')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: BANNER_CREATE_FORM_SCHEMA })
  @UseInterceptors(FileInterceptor('image'))
  async create(
    @Req() req: Request,
    @Body() dto: CreateBannerRequestDto,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_FILE_SIZE }),
          new FileTypeValidator({ fileType: ACCEPTED_IMAGE_TYPES }),
        ],
      }),
    )
    file: Express.Multer.File,
  ) {
    const result = await this.bannerService.createBanner(dto, file);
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
   * Cập nhật banner, cho phép thay ảnh bằng file upload mới.
   */
  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:banners')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: BANNER_UPDATE_FORM_SCHEMA })
  @UseInterceptors(FileInterceptor('image'))
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateBannerRequestDto,
    @UploadedFile(
      new ParseFilePipe({
        fileIsRequired: false,
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_FILE_SIZE }),
          new FileTypeValidator({ fileType: ACCEPTED_IMAGE_TYPES }),
        ],
      }),
    )
    file?: Express.Multer.File,
  ) {
    const result = await this.bannerService.updateBanner(id, dto, file);
    return ApiResponse.success(
      result,
      'Cập nhật banner thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Xóa banner theo ID.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:banners')
  async remove(@Req() req: Request, @Param('id') id: string) {
    await this.bannerService.deleteBanner(id);
    return ApiResponse.success(
      null,
      'Xóa banner thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
