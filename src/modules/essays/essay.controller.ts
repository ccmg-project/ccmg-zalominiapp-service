import type { Request } from 'express';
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
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiBadRequestResponse,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';

import { EssayService } from './services/essay.service';
import { CreateEssayRequestDto } from './dto/request/create-essay.request.dto';
import { UpdateEssayRequestDto } from './dto/request/update-essay.request.dto';
import {
  EssayResponseDto,
  EssayCategoriesResponseDto,
} from './dto/response/essay.response.dto';
import { IsPublic } from 'src/modules/auth/decorators/is-public.decorator';
import { ApiResponse } from 'src/common/response/api-response';
import { GetEssaysQueryDto } from './dto/request/query-essay.request.dto';
import { Permissions } from 'src/modules/permissions/decorators/permission.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDto } from '../auth/interfaces/auth.interface';
import { buildCurrentUserEditorInfo } from '../../common/utils/current-user-editor.util';

@ApiTags('Essays')
@ApiBearerAuth()
@Controller('v1/essays')
export class EssayController {
  constructor(private readonly essayService: EssayService) {}

  // ─────────────────────────────────────────────────────────────────────────────
  // GET /v1/essays/category   ← must be BEFORE /:essayId to avoid route conflict
  // ─────────────────────────────────────────────────────────────────────────────

  @IsPublic()
  @Get('category')
  @ApiOperation({
    summary: 'Lấy danh sách danh mục bài luận',
    description:
      'Trả về danh sách các danh mục (category) hiện có trong hệ thống.',
  })
  @ApiOkResponse({
    description: 'Lấy danh mục thành công',
    schema: {
      example: {
        statusCode: 200,
        success: true,
        data: {
          categories: ['civil', 'criminal', 'land'],
        },
        message: 'Lấy danh sách danh mục thành công',
        timestamp: '2026-04-19T07:00:00.000Z',
        path: '/v1/essays/category',
      },
    },
  })
  async getCategories(@Req() req: Request) {
    const result = await this.essayService.findCategories();
    return ApiResponse.success(
      result,
      'Lấy danh sách danh mục thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // GET /v1/essays?group=...&search=...
  // ─────────────────────────────────────────────────────────────────────────────

  @IsPublic()
  @Get()
  @ApiOperation({
    summary: 'Lấy danh sách bài luận',
    description:
      'Lấy danh sách bài luận. Có thể lọc theo `group` (category) hoặc tìm kiếm theo `search` (tìm trong content và keywords). Nếu cả hai được cung cấp, `search` được ưu tiên.',
  })
  @ApiQuery({
    name: 'group',
    required: false,
    description: 'Lọc theo danh mục (category)',
    example: 'civil',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Tìm kiếm theo từ khóa trong nội dung và keywords',
    example: 'hợp đồng dân sự',
  })
  @ApiOkResponse({
    description: 'Lấy danh sách bài luận thành công',
    schema: {
      example: {
        statusCode: 200,
        success: true,
        data: [
          {
            id: '664a1b2c3d4e5f6a7b8c9d0e',
            content: 'Hợp đồng dân sự là sự thỏa thuận giữa các bên...',
            tag: 'hợp đồng',
            category: 'civil',
            keywords: ['hợp đồng', 'dân sự'],
            isVerified: true,
            isLawUpdating: false,
            createdAt: '2026-04-19T07:00:00.000Z',
            updatedAt: '2026-04-19T07:00:00.000Z',
          },
        ],
        message: 'Lấy danh sách bài luận thành công',
        timestamp: '2026-04-19T07:00:00.000Z',
        path: '/v1/essays',
      },
    },
  })
  async findAll(@Req() req: Request, @Query() query: GetEssaysQueryDto) {
    const result = await this.essayService.findAll(query);
    return ApiResponse.success(
      result,
      'Lấy danh sách bài luận thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // GET /v1/essays/:essayId
  // ─────────────────────────────────────────────────────────────────────────────

  @IsPublic()
  @Get(':essayId')
  @ApiOperation({
    summary: 'Lấy chi tiết một bài luận',
    description: 'Lấy thông tin chi tiết của một bài luận theo ID.',
  })
  @ApiParam({
    name: 'essayId',
    description: 'MongoDB ObjectId của bài luận',
    example: '664a1b2c3d4e5f6a7b8c9d0e',
  })
  @ApiOkResponse({
    description: 'Lấy bài luận thành công',
    type: EssayResponseDto,
  })
  @ApiNotFoundResponse({ description: 'Không tìm thấy bài luận' })
  @ApiBadRequestResponse({ description: 'ID không hợp lệ' })
  async findOne(@Req() req: Request, @Param('essayId') essayId: string) {
    const result = await this.essayService.findOne(essayId);
    return ApiResponse.success(
      result,
      'Lấy bài luận thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // POST /v1/essays
  // ─────────────────────────────────────────────────────────────────────────────

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:essays')
  @ApiOperation({
    summary: 'Tạo bài luận mới',
    description: 'Tạo một bài luận mới. Yêu cầu quyền `essays:create`.',
  })
  @ApiCreatedResponse({
    description: 'Tạo bài luận thành công',
    schema: {
      example: {
        statusCode: 201,
        success: true,
        data: {
          id: '664a1b2c3d4e5f6a7b8c9d0e',
          content: 'Hợp đồng dân sự là sự thỏa thuận giữa các bên...',
          tag: 'hợp đồng',
          category: 'civil',
          keywords: ['hợp đồng', 'dân sự'],
          isVerified: false,
          isLawUpdating: false,
          createdAt: '2026-04-19T07:00:00.000Z',
          updatedAt: '2026-04-19T07:00:00.000Z',
        },
        message: 'Tạo bài luận thành công',
        timestamp: '2026-04-19T07:00:00.000Z',
        path: '/v1/essays',
      },
    },
  })
  @ApiBadRequestResponse({ description: 'Dữ liệu không hợp lệ' })
  @ApiUnauthorizedResponse({ description: 'Chưa xác thực' })
  @ApiForbiddenResponse({ description: 'Không có quyền thực hiện' })
  async create(
    @Req() req: Request,
    @CurrentUser() user: UserDto,
    @Body() dto: CreateEssayRequestDto,
  ) {
    const result = await this.essayService.create(
      dto,
      buildCurrentUserEditorInfo(user),
    );
    return ApiResponse.success(
      result,
      'Tạo bài luận thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PATCH /v1/essays/:id
  // ─────────────────────────────────────────────────────────────────────────────

  @Patch(':id')
  @Permissions('update:essays')
  @ApiOperation({
    summary: 'Cập nhật bài luận',
    description:
      'Cập nhật một bài luận theo ID. Yêu cầu quyền `essays:update`.',
  })
  @ApiParam({
    name: 'id',
    description: 'MongoDB ObjectId của bài luận',
    example: '664a1b2c3d4e5f6a7b8c9d0e',
  })
  @ApiOkResponse({
    description: 'Cập nhật bài luận thành công',
    type: EssayResponseDto,
  })
  @ApiNotFoundResponse({ description: 'Không tìm thấy bài luận' })
  @ApiBadRequestResponse({ description: 'Dữ liệu không hợp lệ' })
  @ApiUnauthorizedResponse({ description: 'Chưa xác thực' })
  @ApiForbiddenResponse({ description: 'Không có quyền thực hiện' })
  async update(
    @Req() req: Request,
    @CurrentUser() user: UserDto,
    @Param('id') id: string,
    @Body() dto: UpdateEssayRequestDto,
  ) {
    const result = await this.essayService.update(
      id,
      dto,
      buildCurrentUserEditorInfo(user),
    );
    return ApiResponse.success(
      result,
      'Cập nhật bài luận thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // DELETE /v1/essays/:id  (soft delete)
  // ─────────────────────────────────────────────────────────────────────────────

  @Delete(':id')
  @Permissions('delete:essays')
  @ApiOperation({
    summary: 'Xóa bài luận (soft delete)',
    description:
      'Xóa mềm một bài luận theo ID (đánh dấu isDeleted = true). Yêu cầu quyền `essays:delete`.',
  })
  @ApiParam({
    name: 'id',
    description: 'MongoDB ObjectId của bài luận',
    example: '664a1b2c3d4e5f6a7b8c9d0e',
  })
  @ApiOkResponse({
    description: 'Xóa bài luận thành công',
    schema: {
      example: {
        statusCode: 200,
        success: true,
        data: { message: 'Xóa bài luận thành công' },
        message: 'Xóa bài luận thành công',
        timestamp: '2026-04-19T07:00:00.000Z',
        path: '/v1/essays/664a1b2c3d4e5f6a7b8c9d0e',
      },
    },
  })
  @ApiNotFoundResponse({ description: 'Không tìm thấy bài luận' })
  @ApiUnauthorizedResponse({ description: 'Chưa xác thực' })
  @ApiForbiddenResponse({ description: 'Không có quyền thực hiện' })
  async remove(@Req() req: Request, @Param('id') id: string) {
    const result = await this.essayService.remove(id);
    return ApiResponse.success(
      result,
      'Xóa bài luận thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
