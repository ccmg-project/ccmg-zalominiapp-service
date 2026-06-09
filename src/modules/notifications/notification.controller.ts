import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  Req,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags, ApiOkResponse, ApiCreatedResponse } from '@nestjs/swagger';
import { NotificationService } from './services/notification.service';
import { ApiResponse } from '../../common/response/api-response';
import { CreateNotificationRequestDto } from './dto/request/create-notification.request.dto';
import { QueryNotificationRequestDto } from './dto/request/query-notification.request.dto';
import { Permissions } from '../permissions/decorators/permission.decorator';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('v1/notifications')
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  // ── User Routes ──────────────────────────────────────────────────────────

  @Get('me')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Lấy danh sách notification của user đang đăng nhập' })
  @ApiOkResponse({ description: 'Lấy danh sách thành công' })
  async getMyNotifications(
    @Req() req: any,
    @Query() query: QueryNotificationRequestDto,
  ) {
    const userId = req.user.sub || req.user._id;
    const result = await this.notificationService.getMyNotifications(userId, query);
    return ApiResponse.success(
      result,
      'Lấy danh sách thông báo thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get('me/unread-count')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Đếm số notification chưa đọc' })
  @ApiOkResponse({ description: 'Đếm thành công' })
  async getUnreadCount(@Req() req: any) {
    const userId = req.user.sub || req.user._id;
    const count = await this.notificationService.getUnreadCount(userId);
    return ApiResponse.success(
      { unreadCount: count },
      'Đếm thông báo chưa đọc thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Patch('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Đánh dấu tất cả notification đã đọc' })
  @ApiOkResponse({ description: 'Đánh dấu thành công' })
  async markAllAsRead(@Req() req: any) {
    const userId = req.user.sub || req.user._id;
    await this.notificationService.markAllAsRead(userId);
    return ApiResponse.success(
      null,
      'Đánh dấu tất cả thông báo đã đọc thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Patch(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Đánh dấu 1 notification đã đọc' })
  @ApiOkResponse({ description: 'Đánh dấu thành công' })
  async markAsRead(@Req() req: any, @Param('id') id: string) {
    const userId = req.user.sub || req.user._id;
    const result = await this.notificationService.markAsRead(id, userId);
    return ApiResponse.success(
      result,
      'Đánh dấu thông báo đã đọc thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  // ── Admin Routes ─────────────────────────────────────────────────────────

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Tạo và gửi notification (Admin)' })
  @ApiCreatedResponse({ description: 'Tạo thông báo thành công' })
  @Permissions('create:notifications')
  async create(@Body() dto: CreateNotificationRequestDto, @Req() req: any) {
    const result = await this.notificationService.createAndNotify(dto);
    return ApiResponse.success(
      result,
      'Tạo và gửi thông báo thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Lấy tất cả notification (Admin)' })
  @ApiOkResponse({ description: 'Lấy danh sách thành công' })
  @Permissions('read:notifications')
  async findAll(@Req() req: any, @Query() query: QueryNotificationRequestDto) {
    const result = await this.notificationService.findAll(query);
    return ApiResponse.success(
      result,
      'Lấy danh sách thông báo thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
