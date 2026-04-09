import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { FlashcardRepository } from '../repositories/flashcard.repository';
import { UserFlashcardDataRepository } from '../repositories/user-flashcard-data.repository';
import { CreateFlashcardRequestDto } from '../dto/request/create-flashcard.request.dto';
import { UpdateProgressRequestDto } from '../dto/request/update-progress.request.dto';
import { Flashcard } from '../schemas/flashcard.schema';

@Injectable()
export class FlashcardService {
  constructor(
    private readonly flashcardRepository: FlashcardRepository,
    private readonly userFlashcardData: UserFlashcardDataRepository,
  ) {}

  // ── 1. Get Cards by Set ─────────────────────────────────────────────────

  async getCardsBySet(setId: string): Promise<Flashcard[]> {
    if (!Types.ObjectId.isValid(setId)) {
      throw new BadRequestException('setId không hợp lệ');
    }
    return this.flashcardRepository.findBySetId(setId);
  }

  // ── 2. Add Card ─────────────────────────────────────────────────────────

  async addCard(
    userId: string,
    setId: string,
    dto: CreateFlashcardRequestDto,
  ): Promise<Flashcard> {
    if (!Types.ObjectId.isValid(setId)) {
      throw new BadRequestException('setId không hợp lệ');
    }
    return this.flashcardRepository.create({
      ...dto,
      setId: new Types.ObjectId(setId),
      creatorId: new Types.ObjectId(userId),
    });
  }

  // ── 3. Update Progress ──────────────────────────────────────────────────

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

    // Verify card exists
    const card = await this.flashcardRepository.findById(cardId);
    if (!card) {
      throw new NotFoundException('Không tìm thấy thẻ');
    }

    return this.userFlashcardData.updateCardProgress(userId, cardId, {
      isMarked: dto.isMarked,
      isCompleted: dto.isCompleted,
    });
  }

  // ── 4. Toggle Save Set ──────────────────────────────────────────

  async toggleSaveSet(
    userId: string,
    setId: string,
  ): Promise<{ saved: boolean }> {
    if (!Types.ObjectId.isValid(setId)) {
      throw new BadRequestException('setId không hợp lệ');
    }
    return this.userFlashcardData.toggleSaveSet(userId, setId);
  }
}
