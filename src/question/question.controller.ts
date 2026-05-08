import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Query,
  Put,
  HttpStatus,
  Req,
  UseInterceptors,
  HttpCode,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiBody,
  ApiParam,
  ApiBearerAuth,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { CacheInterceptor } from '@nestjs/cache-manager';
import { QuestionService } from './services/question.service';
import { CreateQuestionDto } from './dto/request/create-question.request.dto';
import { UpdateQuestionDto } from './dto/request/update-question.request.dto';
import { ApiResponse } from '../common/response/api-response';
import { Permissions } from 'src/permissions/decorators/permission.decorator';
import { GetQuestionsQueryDto } from './dto/request/get-questions-query.request.dto';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { PaginationQueryDto } from 'src/common/dto/pagination-query.dto';

@ApiTags('Questions')
@ApiBearerAuth()
@Controller('v1/questions')
export class QuestionController {
  constructor(private readonly questionService: QuestionService) {}

  @Post()
  @Permissions('create:questions')
  @ApiOperation({ summary: 'Tạo câu hỏi mới' })
  @ApiCreatedResponse({ description: 'Câu hỏi đã được tạo thành công' })
  @ApiBody({ type: CreateQuestionDto })
  async create(
    @Req() req: Request,
    @Body() createQuestionDto: CreateQuestionDto,
  ) {
    const result = await this.questionService.create(createQuestionDto);
    return ApiResponse.success(
      result,
      'Tạo câu hỏi thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  // ── Bookmark endpoints (phải khai báo TRƯỚC :id để tránh conflict) ────────

  @Get('bookmarked')
  @UseInterceptors(CacheInterceptor)
  getBookmarked(
    @CurrentUser('id') userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    return this.questionService.getBookmarkedQuestions(userId, page, limit);
  }

  @Post(':id/bookmark')
  @HttpCode(HttpStatus.OK)
  async bookmarkQuestion(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    await this.questionService.bookmarkQuestion(userId, id);
    return { bookmarked: true };
  }

  @Delete(':id/bookmark')
  @HttpCode(HttpStatus.OK)
  async unbookmarkQuestion(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    await this.questionService.unbookmarkQuestion(userId, id);
    return { bookmarked: false };
  }

  // ── CRUD endpoints ────────────────────────────────────────────────────────

  @Get()
  @UseInterceptors(CacheInterceptor)
  @Permissions('read:questions')
  @ApiOperation({ summary: 'Lấy danh sách câu hỏi (có phân trang)' })
  @ApiOkResponse({ description: 'Lấy danh sách thành công' })
  async findAll(@Req() req: Request, @Query() query: GetQuestionsQueryDto) {
    const { page, limit, category, status } = query;
    const result = await this.questionService.findAll(
      category,
      status,
      page,
      limit,
    );
    return ApiResponse.success(
      result.data,
      'Lấy danh sách câu hỏi thành công',
      HttpStatus.OK,
      req.url,
      result.meta,
    );
  }

  @Get(':id')
  @UseInterceptors(CacheInterceptor)
  @Permissions('read:questions')
  @ApiOperation({ summary: 'Lấy chi tiết câu hỏi' })
  @ApiParam({ name: 'id', description: 'ID của câu hỏi' })
  @ApiOkResponse({ description: 'Lấy chi tiết thành công' })
  async findOne(@Req() req: Request, @Param('id') id: string) {
    const result = await this.questionService.findOne(id);
    return ApiResponse.success(
      result,
      'Lấy chi tiết câu hỏi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Put(':id')
  @Permissions('update:questions')
  @ApiOperation({ summary: 'Cập nhật câu hỏi' })
  @ApiParam({ name: 'id', description: 'ID của câu hỏi' })
  @ApiBody({ type: UpdateQuestionDto })
  @ApiOkResponse({ description: 'Cập nhật thành công' })
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() updateQuestionDto: UpdateQuestionDto,
  ) {
    const result = await this.questionService.update(id, updateQuestionDto);
    return ApiResponse.success(
      result,
      'Cập nhật câu hỏi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Delete(':id')
  @Permissions('delete:questions')
  @ApiOperation({ summary: 'Xóa câu hỏi' })
  @ApiParam({ name: 'id', description: 'ID của câu hỏi' })
  @ApiOkResponse({ description: 'Xóa thành công' })
  async remove(@Req() req: Request, @Param('id') id: string) {
    await this.questionService.remove(id);
    return ApiResponse.success(
      null,
      'Xóa câu hỏi thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
