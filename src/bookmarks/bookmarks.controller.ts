import {
  Controller,
  Get,
  Post,
  Param,
  Delete,
  Query,
  HttpStatus,
  UseInterceptors,
  HttpCode,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiParam,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { CacheInterceptor } from '@nestjs/cache-manager';
import { BookmarksService } from './services/bookmarks.service';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { PaginationQueryDto } from 'src/common/dto/pagination-query.dto';

@ApiTags('Bookmarks')
@ApiBearerAuth()
@Controller('v1/bookmarks')
export class BookmarksController {
  constructor(private readonly bookmarksService: BookmarksService) {}

  @Get()
  @UseInterceptors(CacheInterceptor)
  @ApiOperation({ summary: 'Lấy danh sách câu hỏi đã bookmark' })
  @ApiOkResponse({ description: 'Lấy danh sách thành công' })
  getBookmarked(
    @CurrentUser('id') userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    return this.bookmarksService.getBookmarkedQuestions(userId, page, limit);
  }

  @Post(':questionId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bookmark một câu hỏi' })
  @ApiParam({ name: 'questionId', description: 'ID của câu hỏi' })
  async bookmarkQuestion(
    @Param('questionId') questionId: string,
    @CurrentUser('id') userId: string,
  ) {
    await this.bookmarksService.bookmarkQuestion(userId, questionId);
    return { bookmarked: true };
  }

  @Delete(':questionId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bỏ bookmark một câu hỏi' })
  @ApiParam({ name: 'questionId', description: 'ID của câu hỏi' })
  async unbookmarkQuestion(
    @Param('questionId') questionId: string,
    @CurrentUser('id') userId: string,
  ) {
    await this.bookmarksService.unbookmarkQuestion(userId, questionId);
    return { bookmarked: false };
  }
}
