import type { Request } from 'express';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ApiResponse } from 'src/common/response/api-response';
import { Permissions } from './decorators/permission.decorator';
import { CreateRoleRequestDto } from './dto/create-role.request.dto';
import { ReplaceRolePermissionsRequestDto } from './dto/replace-role-permissions.request.dto';
import { ReplaceUserRolesRequestDto } from './dto/replace-user-roles.request.dto';
import { UpdateRoleRequestDto } from './dto/update-role.request.dto';
import { AdminAccessService } from './services/admin-access.service';

@ApiTags('Admin Access')
@ApiBearerAuth()
@Controller('v1/admin/access')
export class AdminAccessController {
  constructor(private readonly adminAccessService: AdminAccessService) {}

  @Get('permissions')
  @Permissions('read:permissions')
  async listPermissions(@Req() request: Request) {
    const data = await this.adminAccessService.listPermissions();
    return ApiResponse.success(
      data,
      'List permissions successfully',
      HttpStatus.OK,
      request.url,
    );
  }

  @Get('roles')
  @Permissions('read:roles')
  async listRoles(@Req() request: Request) {
    const data = await this.adminAccessService.listRoles();
    return ApiResponse.success(
      data,
      'List roles successfully',
      HttpStatus.OK,
      request.url,
    );
  }

  @Post('roles')
  @Permissions('create:roles')
  async createRole(@Req() request: Request, @Body() dto: CreateRoleRequestDto) {
    const data = await this.adminAccessService.createRole(dto);
    return ApiResponse.success(
      data,
      'Create role successfully',
      HttpStatus.CREATED,
      request.url,
    );
  }

  @Patch('roles/:id')
  @Permissions('update:roles')
  async updateRole(
    @Req() request: Request,
    @Param('id') id: string,
    @Body() dto: UpdateRoleRequestDto,
  ) {
    const data = await this.adminAccessService.updateRole(id, dto);
    return ApiResponse.success(
      data,
      'Update role successfully',
      HttpStatus.OK,
      request.url,
    );
  }

  @Delete('roles/:id')
  @Permissions('delete:roles')
  async deleteRole(@Req() request: Request, @Param('id') id: string) {
    await this.adminAccessService.deleteRole(id);
    return ApiResponse.success(
      null,
      'Delete role successfully',
      HttpStatus.OK,
      request.url,
    );
  }

  @Get('roles/:id/permissions')
  @Permissions('read:roles')
  async getRolePermissions(@Req() request: Request, @Param('id') id: string) {
    const data = await this.adminAccessService.getRolePermissions(id);
    return ApiResponse.success(
      data,
      'Get role permissions successfully',
      HttpStatus.OK,
      request.url,
    );
  }

  @Put('roles/:id/permissions')
  @Permissions('update:permissions')
  async replaceRolePermissions(
    @Req() request: Request,
    @Param('id') id: string,
    @Body() dto: ReplaceRolePermissionsRequestDto,
  ) {
    const data = await this.adminAccessService.replaceRolePermissions(id, dto);
    return ApiResponse.success(
      data,
      'Replace role permissions successfully',
      HttpStatus.OK,
      request.url,
    );
  }

  @Get('users/:userId/roles')
  @Permissions('read:users')
  async getUserRoles(@Req() request: Request, @Param('userId') userId: string) {
    const data = await this.adminAccessService.getUserRoles(userId);
    return ApiResponse.success(
      data,
      'Get user roles successfully',
      HttpStatus.OK,
      request.url,
    );
  }

  @Put('users/:userId/roles')
  @Permissions('update:users')
  async replaceUserRoles(
    @Req() request: Request,
    @Param('userId') userId: string,
    @Body() dto: ReplaceUserRolesRequestDto,
  ) {
    const data = await this.adminAccessService.replaceUserRoles(userId, dto);
    return ApiResponse.success(
      data,
      'Replace user roles successfully',
      HttpStatus.OK,
      request.url,
    );
  }

  @Get('users/:userId/effective-permissions')
  @Permissions('read:users')
  async getUserEffectivePermissions(
    @Req() request: Request,
    @Param('userId') userId: string,
  ) {
    const data =
      await this.adminAccessService.getUserEffectivePermissions(userId);
    return ApiResponse.success(
      data,
      'Get user effective permissions successfully',
      HttpStatus.OK,
      request.url,
    );
  }
}
