import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Query,
  Put,
  HttpCode,
  HttpStatus,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { QuestionService } from './services/question.service';
import { CreateQuestionDto } from './dto/create-question.dto';
import { UpdateQuestionDto } from './dto/update-question.dto';
import { ExamCategory } from '../exams/schemas/exam.schema';
import { CacheInterceptor } from '@nestjs/cache-manager';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

@ApiTags('questions')
@ApiBearerAuth()
@Controller('questions')
export class QuestionController {
  constructor(private readonly questionService: QuestionService) {}

  @Post()
  create(@Body() createQuestionDto: CreateQuestionDto) {
    return this.questionService.create(createQuestionDto);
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
  findAll(@Query('category') category?: ExamCategory) {
    if (category) {
      return this.questionService.findByCategory(category);
    }
    return this.questionService.findAll();
  }

  @Get(':id')
  @UseInterceptors(CacheInterceptor)
  findOne(@Param('id') id: string) {
    return this.questionService.findOne(id);
  }

  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() updateQuestionDto: UpdateQuestionDto,
  ) {
    return this.questionService.update(id, updateQuestionDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.questionService.remove(id);
  }
}
