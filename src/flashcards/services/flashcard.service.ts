import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { FlashcardRepository } from '../repositories/flashcard.repository';
import { FlashcardSetRepository } from '../repositories/flashcard-set.repository';
import { UserFlashcardDataRepository } from '../repositories/user-flashcard-data.repository';
import { CreateFlashcardRequestDto } from '../dto/request/create-flashcard.request.dto';
import { CreateFlashcardSetRequestDto } from '../dto/request/create-flashcard-set.request.dto';
import { UpdateFlashcardSetRequestDto } from '../dto/request/update-flashcard-set.request.dto';
import { UpdateProgressRequestDto } from '../dto/request/update-progress.request.dto';
import { Flashcard } from '../schemas/flashcard.schema';
import { FlashcardSet } from '../schemas/flashcard-set.schema';

@Injectable()
export class FlashcardService {
  constructor(
    private readonly flashcardRepository: FlashcardRepository,
    private readonly flashcardSetRepository: FlashcardSetRepository,
    private readonly userFlashcardData: UserFlashcardDataRepository,
  ) {}

  // ═══════════════════════════════════════════════════════════════════════
  //  Flashcard Sets
  // ═══════════════════════════════════════════════════════════════════════

  // ── Create Set ──────────────────────────────────────────────────────────

  async createSet(
    userId: string,
    dto: CreateFlashcardSetRequestDto,
  ): Promise<FlashcardSet> {
    return this.flashcardSetRepository.create({
      ...dto,
      creatorId: new Types.ObjectId(userId),
    });
  }

  // ── Get My Sets ─────────────────────────────────────────────────────────

  async getMysets(userId: string): Promise<FlashcardSet[]> {
    return this.flashcardSetRepository.findByCreator(userId);
  }

  // ── Get Sets by IDs (for saved sets) ────────────────────────────────────

  async getSetsByIds(userId: string): Promise<FlashcardSet[]> {
    const savedSetIds = await this.userFlashcardData.getSavedSets(userId);
    if (savedSetIds.length === 0) return [];
    return this.flashcardSetRepository.findByIds(savedSetIds);
  }

  // ── Get Set by ID ───────────────────────────────────────────────────────

  async getSetById(setId: string): Promise<FlashcardSet> {
    if (!Types.ObjectId.isValid(setId)) {
      throw new BadRequestException('setId không hợp lệ');
    }
    const set = await this.flashcardSetRepository.findById(setId);
    if (!set) {
      throw new NotFoundException('Không tìm thấy bộ thẻ');
    }
    return set;
  }

  // ── Update Set ──────────────────────────────────────────────────────────

  async updateSet(
    userId: string,
    setId: string,
    dto: UpdateFlashcardSetRequestDto,
  ): Promise<FlashcardSet> {
    if (!Types.ObjectId.isValid(setId)) {
      throw new BadRequestException('setId không hợp lệ');
    }
    const set = await this.flashcardSetRepository.findById(setId);
    if (!set) {
      throw new NotFoundException('Không tìm thấy bộ thẻ');
    }
    if (set.creatorId.toString() !== userId) {
      throw new ForbiddenException('Bạn không có quyền sửa bộ thẻ này');
    }
    const updated = await this.flashcardSetRepository.update(setId, dto);
    return updated!;
  }

  // ── Delete Set (cascade delete cards) ───────────────────────────────────

  async deleteSet(userId: string, setId: string): Promise<void> {
    if (!Types.ObjectId.isValid(setId)) {
      throw new BadRequestException('setId không hợp lệ');
    }
    const set = await this.flashcardSetRepository.findById(setId);
    if (!set) {
      throw new NotFoundException('Không tìm thấy bộ thẻ');
    }
    if (set.creatorId.toString() !== userId) {
      throw new ForbiddenException('Bạn không có quyền xoá bộ thẻ này');
    }
    await this.flashcardRepository.deleteBySetId(setId);
    await this.flashcardSetRepository.delete(setId);
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  Flashcard Cards
  // ═══════════════════════════════════════════════════════════════════════

  // ── Get Cards by Set ────────────────────────────────────────────────────

  async getCardsBySet(setId: string): Promise<Flashcard[]> {
    if (!Types.ObjectId.isValid(setId)) {
      throw new BadRequestException('setId không hợp lệ');
    }
    return this.flashcardRepository.findBySetId(setId);
  }

  // ── Add Card ────────────────────────────────────────────────────────────

  async addCard(
    userId: string,
    setId: string,
    dto: CreateFlashcardRequestDto,
  ): Promise<Flashcard> {
    if (!Types.ObjectId.isValid(setId)) {
      throw new BadRequestException('setId không hợp lệ');
    }
    const set = await this.flashcardSetRepository.findById(setId);
    if (!set) {
      throw new NotFoundException('Không tìm thấy bộ thẻ');
    }
    return this.flashcardRepository.create({
      ...dto,
      setId: new Types.ObjectId(setId),
      creatorId: new Types.ObjectId(userId),
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  User Progress & Saved Sets
  // ═══════════════════════════════════════════════════════════════════════

  // ── Update Progress ─────────────────────────────────────────────────────

  async updateProgress(
    userId: string,
    cardId: string,
    dto: UpdateProgressRequestDto,
  ) {
    if (!Types.ObjectId.isValid(cardId)) {
      throw new BadRequestException('cardId không hợp lệ');
    }

    if (dto.isMarked === undefined && dto.isCompleted === undefined) {
      throw new BadRequestException(
        'Cần ít nhất một trong isMarked hoặc isCompleted',
      );
    }

    const card = await this.flashcardRepository.findById(cardId);
    if (!card) {
      throw new NotFoundException('Không tìm thấy thẻ');
    }

    return this.userFlashcardData.updateCardProgress(userId, cardId, {
      isMarked: dto.isMarked,
      isCompleted: dto.isCompleted,
    });
  }

  // ── Toggle Save Set ─────────────────────────────────────────────────────

  async toggleSaveSet(
    userId: string,
    setId: string,
  ): Promise<{ saved: boolean }> {
    if (!Types.ObjectId.isValid(setId)) {
      throw new BadRequestException('setId không hợp lệ');
    }
    return this.userFlashcardData.toggleSaveSet(userId, setId);
  }

  // ── Get Saved Sets ──────────────────────────────────────────────────────

  async getSavedSets(userId: string): Promise<FlashcardSet[]> {
    return this.getSetsByIds(userId);
  }

  // ── Get Progress by Set ─────────────────────────────────────────────────

  async getProgressBySet(
    userId: string,
    setId: string,
  ): Promise<Record<string, { isMarked: boolean; isCompleted: boolean }>> {
    if (!Types.ObjectId.isValid(setId)) {
      throw new BadRequestException('setId không hợp lệ');
    }
    const cards = await this.flashcardRepository.findBySetId(setId);
    const cardIds = cards.map((c) => (c as any)._id.toString());
    if (cardIds.length === 0) return {};

    const progressMap = await this.userFlashcardData.getCardProgress(
      userId,
      cardIds,
    );
    const result: Record<string, { isMarked: boolean; isCompleted: boolean }> =
      {};
    for (const [cardId, progress] of progressMap) {
      result[cardId] = progress;
    }
    return result;
  }
}
