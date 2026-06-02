import { Controller, Get, Post, Body, HttpStatus, Req } from '@nestjs/common';
import { ApiOperation, ApiTags, ApiOkResponse, ApiCreatedResponse, ApiBearerAuth } from '@nestjs/swagger';
import { AnnouncementService } from './services/announcement.service';
import { ApiResponse } from '../../common/response/api-response';
import { IsPublic } from '../auth/decorators/is-public.decorator';
import { CreateAnnouncementRequestDto } from './dto/request/create-announcement.request.dto';
import { Permissions } from '../permissions/decorators/permission.decorator';

@ApiTags('Announcements')
@ApiBearerAuth()
@Controller('announcements')
export class AnnouncementController {
  constructor(private readonly announcementService: AnnouncementService) { }

  @IsPublic()
  @Get('active')
  @ApiOperation({ summary: 'Lấy danh sách thông báo đang hoạt động' })
  @ApiOkResponse({ description: 'Lấy danh sách thành công' })
  async getActive(@Req() req: Request) {
    const result = await this.announcementService.getActiveAnnouncements();
    return ApiResponse.success(
      result,
      'Lấy danh sách thông báo thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Post()
  @ApiOperation({ summary: 'Tạo thông báo mới' })
  @ApiCreatedResponse({ description: 'Tạo thông báo thành công' })
  @Permissions('create:announcements')
  async create(@Body() dto: CreateAnnouncementRequestDto, @Req() req: Request) {
    const result = await this.announcementService.create(dto);
    return ApiResponse.success(
      result,
      'Tạo thông báo thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }
}
