// import type { Request } from 'express';
// import { Controller, Get, HttpStatus, Param, Req, UseGuards } from '@nestjs/common';
// import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
// import { RoleService } from './services/role.service';
// import { ApiResponse } from '../common/response/api-response';
// import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
// import { PermissionsGuard } from '../auth/guards/permissions.guard';
// import { RequirePermissions } from '../auth/decorators/permission.decorator';
// import { Permission } from '../auth/enums/permission.enum';

// @ApiTags('Roles')
// @ApiBearerAuth()
// @Controller('v1/roles')
// @UseGuards(JwtAuthGuard, PermissionsGuard)
// export class RolesController {
//   constructor(private readonly roleService: RoleService) {}

//   @Get()
//   @RequirePermissions(Permission.ROLE_READ)
//   async findAll(@Req() req: Request) {
//     const roles = await this.roleService.findAll();
//     return ApiResponse.success(roles, 'Lấy danh sách role thành công', HttpStatus.OK, req.url);
//   }

//   @Get(':id')
//   @RequirePermissions(Permission.ROLE_READ)
//   async findOne(@Req() req: Request, @Param('id') id: string) {
//     const role = await this.roleService.findOne(id);
//     return ApiResponse.success(role, 'Lấy chi tiết role thành công', HttpStatus.OK, req.url);
//   }
// }
