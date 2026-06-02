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
  UseGuards,
  UseInterceptors,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';

import {
  ApiBearerAuth,
  ApiTags,
  ApiOperation,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { CacheInterceptor } from '@nestjs/cache-manager';
import { JwtAuthGuard, JwtPayload } from '../auth/guards/jwt-auth.guard';
import { FlashcardService } from './services/flashcard.service';
import { CreateFlashcardRequestDto } from './dto/request/create-flashcard.request.dto';
import { CreateFlashcardSetRequestDto } from './dto/request/create-flashcard-set.request.dto';
import { UpdateFlashcardSetRequestDto } from './dto/request/update-flashcard-set.request.dto';
import { UpdateProgressRequestDto } from './dto/request/update-progress.request.dto';
import { ApiResponse } from '../../common/response/api-response';

@ApiTags('Flashcards')
@ApiBearerAuth()
// @UseGuards(JwtAuthGuard)
@Controller('v1/flashcards')
export class FlashcardController {
  constructor(private readonly flashcardService: FlashcardService) { }

  // ═══════════════════════════════════════════════════════════════════════
  //  Flashcard Sets
  // ═══════════════════════════════════════════════════════════════════════

  // ── POST /v1/flashcards/sets ──────────────────────────────────────────

  @Post('sets')
  @ApiOperation({ summary: 'Tạo bộ thẻ mới' })
  @HttpCode(HttpStatus.CREATED)
  async createSet(
    @Req() req: Request,
    @Body() dto: CreateFlashcardSetRequestDto,
  ) {
    const user = req['user'] as JwtPayload;
    const result = await this.flashcardService.createSet(user.sub, dto);
    return ApiResponse.success(
      result,
      'Tạo bộ thẻ thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  // ── GET /v1/flashcards/sets/me ────────────────────────────────────────

  @Get('sets/me')
  @ApiOperation({ summary: 'Lấy danh sách bộ thẻ do user tạo' })
  @HttpCode(HttpStatus.OK)
  async getMySets(@Req() req: Request) {
    const user = req['user'] as JwtPayload;
    const result = await this.flashcardService.getMysets(user.sub);
    return ApiResponse.success(
      result,
      'Lấy danh sách bộ thẻ thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  // ── GET /v1/flashcards/sets/saved ─────────────────────────────────────

  @Get('sets/saved')
  @ApiOperation({ summary: 'Lấy danh sách bộ thẻ đã lưu' })
  @HttpCode(HttpStatus.OK)
  async getSavedSets(@Req() req: Request) {
    const user = req['user'] as JwtPayload;
    const result = await this.flashcardService.getSavedSets(user.sub);
    return ApiResponse.success(
      result,
      'Lấy danh sách bộ thẻ đã lưu thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  // ── GET /v1/flashcards/sets/:setId ────────────────────────────────────

  @Get('sets/:setId')
  @ApiOperation({ summary: 'Lấy bộ thẻ theo ID' })
  @ApiParam({ name: 'setId', description: 'ID bộ thẻ', type: String })
  @HttpCode(HttpStatus.OK)
  async getSetById(@Req() req: Request, @Param('setId') setId: string) {
    const result = await this.flashcardService.getSetById(setId);
    return ApiResponse.success(
      result,
      'Lấy bộ thẻ thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  // ── PATCH /v1/flashcards/sets/:setId ──────────────────────────────────

  @Patch('sets/:setId')
  @ApiOperation({ summary: 'Cập nhật bộ thẻ (chỉ chủ sở hữu)' })
  @ApiParam({ name: 'setId', description: 'ID bộ thẻ', type: String })
  @HttpCode(HttpStatus.OK)
  async updateSet(
    @Req() req: Request,
    @Param('setId') setId: string,
    @Body() dto: UpdateFlashcardSetRequestDto,
  ) {
    const user = req['user'] as JwtPayload;
    const result = await this.flashcardService.updateSet(user.sub, setId, dto);
    return ApiResponse.success(
      result,
      'Cập nhật bộ thẻ thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  // ── DELETE /v1/flashcards/sets/:setId ─────────────────────────────────

  @Delete('sets/:setId')
  @ApiOperation({ summary: 'Xoá bộ thẻ + cascade xoá cards (chỉ chủ sở hữu)' })
  @ApiParam({ name: 'setId', description: 'ID bộ thẻ', type: String })
  @HttpCode(HttpStatus.OK)
  async deleteSet(@Req() req: Request, @Param('setId') setId: string) {
    const user = req['user'] as JwtPayload;
    await this.flashcardService.deleteSet(user.sub, setId);
    return ApiResponse.success(
      null,
      'Xoá bộ thẻ thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  // ── POST /v1/flashcards/sets/:setId/save ──────────────────────────────

  @Post('sets/:setId/save')
  @ApiOperation({ summary: 'Toggle lưu/bỏ lưu bộ thẻ' })
  @ApiParam({ name: 'setId', description: 'ID bộ thẻ', type: String })
  @HttpCode(HttpStatus.OK)
  async toggleSaveSet(@Req() req: Request, @Param('setId') setId: string) {
    const user = req['user'] as JwtPayload;
    const result = await this.flashcardService.toggleSaveSet(user.sub, setId);
    const message = result.saved
      ? 'Lưu bộ thẻ thành công'
      : 'Bỏ lưu bộ thẻ thành công';
    return ApiResponse.success(result, message, HttpStatus.OK, req.url);
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  Flashcard Cards
  // ═══════════════════════════════════════════════════════════════════════

  // ── GET /v1/flashcards?setId=:setId ───────────────────────────────────

  @Get()
  @ApiOperation({ summary: 'Lấy danh sách thẻ theo bộ' })
  @ApiQuery({
    name: 'setId',
    description: 'ID bộ thẻ',
    required: true,
    type: String,
  })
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

  // ── POST /v1/flashcards/:setId/cards ──────────────────────────────────

  @Post(':setId/cards')
  @ApiOperation({ summary: 'Thêm thẻ vào bộ' })
  @ApiParam({ name: 'setId', description: 'ID bộ thẻ', type: String })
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

  // ═══════════════════════════════════════════════════════════════════════
  //  User Progress
  // ═══════════════════════════════════════════════════════════════════════

  // ── PATCH /v1/flashcards/:cardId/progress ─────────────────────────────

  @Patch(':cardId/progress')
  @ApiOperation({ summary: 'Cập nhật tiến độ học thẻ' })
  @ApiParam({ name: 'cardId', description: 'ID thẻ', type: String })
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

  // ── GET /v1/flashcards/sets/:setId/progress ───────────────────────────

  @Get('sets/:setId/progress')
  @ApiOperation({ summary: 'Lấy tiến độ học theo bộ thẻ' })
  @ApiParam({ name: 'setId', description: 'ID bộ thẻ', type: String })
  @HttpCode(HttpStatus.OK)
  async getProgressBySet(@Req() req: Request, @Param('setId') setId: string) {
    const user = req['user'] as JwtPayload;
    const result = await this.flashcardService.getProgressBySet(
      user.sub,
      setId,
    );
    return ApiResponse.success(
      result,
      'Lấy tiến độ thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
