import type { Request } from 'express';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponse } from 'src/common/response/api-response';
import { Permissions } from 'src/modules/permissions/decorators/permission.decorator';
import { AdminUpdateUserRequestDto } from './dto/request/admin-update-user.request.dto';
import { AdminUserQueryRequestDto } from './dto/request/admin-user-query.request.dto';
import { UserService } from './user.service';

@ApiTags('Admin Users')
@ApiBearerAuth()
@Controller('v1/admin/users')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get()
  @Permissions('read:users')
  @ApiOperation({ summary: 'Lấy danh sách người dùng cho màn quản trị' })
  async listUsers(@Req() request: Request, @Query() query: AdminUserQueryRequestDto) {
    const result = await this.userService.listAdminUsers(query);
    return ApiResponse.success(
      result.data,
      'Lấy danh sách người dùng thành công',
      HttpStatus.OK,
      request.url,
      {
        pagination: result.pagination,
        summary: result.summary,
      },
    );
  }

  @Get(':id')
  @Permissions('read:users')
  @ApiOperation({ summary: 'Lấy chi tiết người dùng cho màn quản trị' })
  async getUser(@Req() request: Request, @Param('id') id: string) {
    const user = await this.userService.getAdminUserById(id);
    return ApiResponse.success(
      user,
      'Lấy thông tin người dùng thành công',
      HttpStatus.OK,
      request.url,
    );
  }

  @Put(':id')
  @Permissions('update:users')
  @ApiOperation({ summary: 'Cập nhật người dùng từ màn quản trị' })
  async updateUser(
    @Req() request: Request,
    @Param('id') id: string,
    @Body() dto: AdminUpdateUserRequestDto,
  ) {
    const user = await this.userService.updateAdminUser(id, dto);
    return ApiResponse.success(
      user,
      'Cập nhật người dùng thành công',
      HttpStatus.OK,
      request.url,
    );
  }

  @Delete(':id')
  @Permissions('delete:users')
  @ApiOperation({ summary: 'Xóa người dùng từ màn quản trị' })
  async deleteUser(@Req() request: Request, @Param('id') id: string) {
    await this.userService.deleteAdminUser(id);
    return ApiResponse.success(
      null,
      'Xóa người dùng thành công',
      HttpStatus.OK,
      request.url,
    );
  }
}
