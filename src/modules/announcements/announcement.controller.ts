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
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AnnouncementService } from './services/announcement.service';
import { ApiResponse } from '../../common/response/api-response';
import { IsPublic } from '../auth/decorators/is-public.decorator';
import { CreateAnnouncementRequestDto } from './dto/request/create-announcement.request.dto';
import { UpdateAnnouncementRequestDto } from './dto/request/update-announcement.request.dto';
import { QueryAnnouncementRequestDto } from './dto/request/query-announcement.request.dto';
import { ReorderAnnouncementsRequestDto } from './dto/request/reorder-announcements.request.dto';
import { Permissions } from '../permissions/decorators/permission.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDto } from '../auth/interfaces/auth.interface';
import { buildApprovalActor } from '../approval/utils/approval-actor.util';

@ApiTags('Announcements')
@ApiBearerAuth()
@Controller('v1/announcements')
export class AnnouncementController {
  constructor(private readonly announcementService: AnnouncementService) {}

  /**
   * Lấy danh sách thông báo đang hiệu lực cho client.
   */
  @IsPublic()
  @Get('active')
  @HttpCode(HttpStatus.OK)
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

  /**
   * Kiểm tra trùng tiêu đề trước khi tạo hoặc cập nhật.
   */
  @Get('check-duplicate')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:announcements')
  @ApiOperation({ summary: 'Kiểm tra tiêu đề thông báo bị trùng' })
  async checkDuplicate(
    @Req() req: Request,
    @Query('title') title: string,
    @Query('excludeId') excludeId?: string,
  ) {
    const result = await this.announcementService.checkDuplicateTitle(
      title,
      excludeId,
    );
    return ApiResponse.success(
      result,
      'Kiểm tra trùng tiêu đề thông báo thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Lấy danh sách thông báo cho màn quản trị.
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  @Permissions('read:announcements')
  @ApiOperation({ summary: 'Lấy danh sách thông báo' })
  async findAll(
    @Req() req: Request,
    @Query() query: QueryAnnouncementRequestDto,
  ) {
    const result = await this.announcementService.findAll(query);
    return ApiResponse.success(
      result,
      'Lấy danh sách thông báo thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Tạo thông báo mới.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Tạo thông báo mới' })
  @ApiCreatedResponse({ description: 'Tạo thông báo thành công' })
  @Permissions('create:announcements')
  async create(
    @Body() dto: CreateAnnouncementRequestDto,
    @Req() req: Request,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.announcementService.create(
      dto,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Tạo thông báo thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  /**
   * Cập nhật thứ tự hiển thị nhiều thông báo trong một request.
   */
  @Put('reorder')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:announcements')
  @ApiOperation({ summary: 'Cập nhật thứ tự hiển thị thông báo' })
  async reorder(
    @Req() req: Request,
    @Body() dto: ReorderAnnouncementsRequestDto,
  ) {
    const result = await this.announcementService.reorder(dto);
    return ApiResponse.success(
      result,
      'Cập nhật thứ tự hiển thị thông báo thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Lấy chi tiết một thông báo theo id.
   */
  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:announcements')
  @ApiOperation({ summary: 'Lấy chi tiết thông báo' })
  async findOne(@Req() req: Request, @Param('id') id: string) {
    const result = await this.announcementService.findOne(id);
    return ApiResponse.success(
      result,
      'Lấy chi tiết thông báo thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Cập nhật thông báo bằng PATCH.
   */
  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:announcements')
  @ApiOperation({ summary: 'Cập nhật thông báo' })
  async patch(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateAnnouncementRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.announcementService.update(
      id,
      dto,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Cập nhật thông báo thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Cập nhật thông báo bằng PUT để tương thích luồng admin cũ.
   */
  @Put(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:announcements')
  @ApiOperation({ summary: 'Cập nhật thông báo' })
  async put(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateAnnouncementRequestDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.announcementService.update(
      id,
      dto,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result,
      'Cập nhật thông báo thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Xóa thông báo theo id.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:announcements')
  @ApiOperation({ summary: 'Xóa thông báo' })
  async remove(
    @Req() req: Request,
    @Param('id') id: string,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.announcementService.remove(
      id,
      buildApprovalActor(user),
    );
    return ApiResponse.success(
      result ?? null,
      'Xóa thông báo thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
