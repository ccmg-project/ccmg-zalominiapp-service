import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';

import { ApiBearerAuth } from '@nestjs/swagger';
import { CacheInterceptor } from '@nestjs/cache-manager';
import { JwtAuthGuard, JwtPayload } from '../auth/guards/jwt-auth.guard';
import { FlashcardService } from './services/flashcard.service';
import { CreateFlashcardRequestDto } from './dto/request/create-flashcard.request.dto';
import { UpdateProgressRequestDto } from './dto/request/update-progress.request.dto';
import { ApiResponse } from '../common/response/api-response';

@ApiBearerAuth()
@Controller('v1/flashcards')
export class FlashcardController {
  constructor(private readonly flashcardService: FlashcardService) {}

  // ── 1. GET /v1/flashcards?setId=:setId ────────────────────────────────

  @Get()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(CacheInterceptor)
  async getCardsBySet(@Req() req: Request, @Query('setId') setId: string) {
    if (!setId) {
      return ApiResponse.error(
        HttpStatus.BAD_REQUEST,
        'setId là bắt buộc',
        req.url,
      );
    }
    const result = await this.flashcardService.getCardsBySet(setId);
    return ApiResponse.success(
      result,
      'Lấy danh sách thẻ thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  // ── 2. POST /v1/flashcards/:setId/cards ───────────────────────────────

  @Post(':setId/cards')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async addCard(
    @Req() req: Request,
    @Param('setId') setId: string,
    @Body() dto: CreateFlashcardRequestDto,
  ) {
    const user = req['user'] as JwtPayload;
    const result = await this.flashcardService.addCard(user.sub, setId, dto);
    return ApiResponse.success(
      result,
      'Thêm thẻ thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  // ── 3. PATCH /v1/flashcards/:cardId/progress ─────────────────────────

  @Patch(':cardId/progress')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async updateProgress(
    @Req() req: Request,
    @Param('cardId') cardId: string,
    @Body() dto: UpdateProgressRequestDto,
  ) {
    const user = req['user'] as JwtPayload;
    const result = await this.flashcardService.updateProgress(
      user.sub,
      cardId,
      dto,
    );
    return ApiResponse.success(
      result,
      'Cập nhật tiến độ thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  // ── 4. POST /v1/flashcards/sets/:setId/save ──────────────────────────

  @Post('sets/:setId/save')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async toggleSaveSet(@Req() req: Request, @Param('setId') setId: string) {
    const user = req['user'] as JwtPayload;
    const result = await this.flashcardService.toggleSaveSet(user.sub, setId);
    const message = result.saved
      ? 'Lưu bộ thẻ thành công'
      : 'Bỏ lưu bộ thẻ thành công';
    return ApiResponse.success(result, message, HttpStatus.OK, req.url);
  }
}
