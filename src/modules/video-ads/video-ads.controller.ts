import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { VideoAdsService } from './services/video-ads.service';
import { CreateVideoAdRequestDto } from './dto/create-video-ad.request.dto';
import { UpdateVideoAdRequestDto } from './dto/update-video-ad.request.dto';
import { QueryVideoAdRequestDto } from './dto/query-video-ad.request.dto';
import { ApiResponse } from '../../common/response/api-response';
import { IsPublic } from '../auth/decorators/is-public.decorator';
import { Permissions } from '../permissions/decorators/permission.decorator';

@ApiTags('Video Ads')
@ApiBearerAuth()
@Controller('v1/video-ads')
export class VideoAdsController {
  constructor(private readonly videoAdsService: VideoAdsService) { }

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

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:video_ads')
  async create(@Req() req: Request, @Body() dto: CreateVideoAdRequestDto) {
    const result = await this.videoAdsService.create(dto);
    return ApiResponse.success(
      result,
      'Tạo video quảng cáo thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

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

  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:video_ads')
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateVideoAdRequestDto,
  ) {
    const result = await this.videoAdsService.update(id, dto);
    return ApiResponse.success(
      result,
      'Cập nhật video quảng cáo thành công',
      HttpStatus.OK,
      req.url,
    );
  }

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
