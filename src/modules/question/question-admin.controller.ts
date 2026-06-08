import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiResponse } from '../../common/response/api-response';
import { buildCurrentUserEditorInfo } from '../../common/utils/current-user-editor.util';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDto } from '../auth/interfaces/auth.interface';
import { Permissions } from '../permissions/decorators/permission.decorator';
import { CreateQuestionDto } from './dto/request/create-question.request.dto';
import {
  CheckQuestionExistenceRequestDto,
} from './dto/request/question-admin.request.dto';
import { UpdateQuestionDto } from './dto/request/update-question.request.dto';
import { QuestionAdminService } from './services/question-admin.service';

@ApiTags('Questions')
@ApiBearerAuth()
@Controller('v1/categories/:category/questions')
export class QuestionAdminController {
  constructor(private readonly questionAdminService: QuestionAdminService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:questions')
  @ApiOperation({ summary: 'Tạo câu hỏi trong danh mục' })
  @ApiParam({ name: 'category', description: 'Danh mục câu hỏi: CO_SO hoặc CHUYEN_MON' })
  @ApiBody({ type: CreateQuestionDto })
  @ApiCreatedResponse({ description: 'Tạo câu hỏi thành công' })
  async createByCategory(
    @Req() req: Request,
    @Param('category') category: string,
    @Body() dto: CreateQuestionDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.questionAdminService.createByCategory(
      category,
      dto,
      buildCurrentUserEditorInfo(user),
    );
    return ApiResponse.success(
      result,
      'Tạo câu hỏi thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  @Post('check-existence')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:questions')
  @ApiOperation({ summary: 'Kiểm tra danh sách câu hỏi đã tồn tại' })
  @ApiParam({ name: 'category', description: 'Danh mục câu hỏi: CO_SO hoặc CHUYEN_MON' })
  @ApiBody({ type: CheckQuestionExistenceRequestDto })
  @ApiOkResponse({ description: 'Kiểm tra trùng thành công' })
  async checkExistence(
    @Req() req: Request,
    @Param('category') category: string,
    @Body() dto: CheckQuestionExistenceRequestDto,
  ) {
    const result = await this.questionAdminService.checkExistence(
      category,
      dto,
    );
    return ApiResponse.success(
      result,
      'Kiểm tra câu hỏi tồn tại thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Put(':questionId')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:questions')
  @ApiOperation({ summary: 'Cập nhật câu hỏi trong danh mục' })
  @ApiParam({ name: 'category', description: 'Danh mục câu hỏi: CO_SO hoặc CHUYEN_MON' })
  @ApiParam({ name: 'questionId', description: 'ID câu hỏi' })
  @ApiBody({ type: UpdateQuestionDto })
  @ApiOkResponse({ description: 'Cập nhật câu hỏi thành công' })
  async updateByCategory(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('questionId') questionId: string,
    @Body() dto: UpdateQuestionDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.questionAdminService.updateByCategory(
      category,
      questionId,
      dto,
      buildCurrentUserEditorInfo(user),
    );
    return ApiResponse.success(
      result,
      'Cập nhật câu hỏi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Delete(':questionId')
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:questions')
  @ApiOperation({ summary: 'Xóa câu hỏi trong danh mục' })
  @ApiParam({ name: 'category', description: 'Danh mục câu hỏi: CO_SO hoặc CHUYEN_MON' })
  @ApiParam({ name: 'questionId', description: 'ID câu hỏi' })
  @ApiOkResponse({ description: 'Xóa câu hỏi thành công' })
  async deleteByCategory(
    @Req() req: Request,
    @Param('category') category: string,
    @Param('questionId') questionId: string,
  ) {
    const result = await this.questionAdminService.deleteByCategory(
      category,
      questionId,
    );
    return ApiResponse.success(
      result,
      'Xóa câu hỏi thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
