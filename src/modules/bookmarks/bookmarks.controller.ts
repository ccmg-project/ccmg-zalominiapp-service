import {
  Controller,
  Get,
  Post,
  Delete,
  Query,
  HttpStatus,
  UseInterceptors,
  HttpCode,
  Body,
  Req,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { CacheInterceptor } from '@nestjs/cache-manager';
import { BookmarksService } from './services/bookmarks.service';
import { CurrentUser } from 'src/modules/auth/decorators/current-user.decorator';
import { PaginationQueryDto } from 'src/common/dto/pagination-query.dto';
import { Permissions } from 'src/modules/permissions/decorators/permission.decorator';
import { BulkBookmarkDto } from './dto/bulk-bookmark.dto';
import { ApiResponse } from '../../common/response/api-response';

@ApiTags('Bookmarks')
@ApiBearerAuth()
@Controller('v1/bookmarks')
export class BookmarksController {
  constructor(private readonly bookmarksService: BookmarksService) { }

  @Get()
  @UseInterceptors(CacheInterceptor)
  @Permissions('read:bookmarks')
  @ApiOperation({ summary: 'Lấy danh sách câu hỏi đã bookmark' })
  @ApiOkResponse({ description: 'Lấy danh sách thành công' })
  async getBookmarked(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const result = await this.bookmarksService.getBookmarkedQuestions(userId, page, limit);
    return ApiResponse.success(
      result.data,
      'Lấy danh sách bookmark thành công',
      HttpStatus.OK,
      req.url,
      result.pagination
    );
  }

  @Post('bulk')
  @HttpCode(HttpStatus.OK)
  @Permissions('create:bookmarks')
  @ApiOperation({ summary: 'Bookmark 1 hoặc nhiều câu hỏi' })
  async bookmarkQuestion(
    @Req() req: Request,
    @Body() body: BulkBookmarkDto,
    @CurrentUser('id') userId: string,
  ) {
    await this.bookmarksService.bookmarkQuestionBulk(userId, body.ids);
    return ApiResponse.success(
      null,
      `Đã lưu bookmark thành công cho ${body.ids.length} câu hỏi`,
      HttpStatus.OK,
      req.url
    );
  }

  @Delete()
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:bookmarks')
  @ApiOperation({ summary: 'Bỏ bookmark 1 hoặc nhiều câu hỏi' })
  async unbookmarkQuestion(
    @Req() req: Request,
    @Body() body: BulkBookmarkDto,
    @CurrentUser('id') userId: string,
  ) {
    await this.bookmarksService.unbookmarkQuestionBulk(userId, body.ids);
    return ApiResponse.success(
      null,
      `Đã bỏ lưu bookmark thành công cho ${body.ids.length} câu hỏi`,
      HttpStatus.OK,
      req.url
    );
  }

  @Delete('clear/all')
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:bookmarks')
  @ApiOperation({ summary: 'Xóa toàn bộ câu hỏi đã bookmark' })
  async clearAll(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
  ) {
    await this.bookmarksService.clearMyBookmarks(userId);
    return ApiResponse.success(
      null,
      'Đã xóa toàn bộ câu hỏi đã bookmark thành công',
      HttpStatus.OK,
      req.url
    );
  }
}
