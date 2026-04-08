import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Types } from "mongoose";
import { FlashcardRepository } from "../repositories/flashcard.repository";
import { UserCardProgressRepository } from "../repositories/user-card-progress.repository";
import { UserSavedSetRepository } from "../repositories/user-saved-set.repository";
import { CreateFlashcardRequestDto } from "../dto/request/create-flashcard.request.dto";
import { UpdateProgressRequestDto } from "../dto/request/update-progress.request.dto";
import { Flashcard } from "../schemas/flashcard.schema";
import { UserCardProgress } from "../schemas/user-card-progress.schema";

@Injectable()
export class FlashcardService {
  constructor(
    private readonly flashcardRepository: FlashcardRepository,
    private readonly progressRepository: UserCardProgressRepository,
    private readonly savedSetRepository: UserSavedSetRepository,
  ) {}

  // ── 1. Get Cards by Set ─────────────────────────────────────────────────

  async getCardsBySet(setId: string): Promise<Flashcard[]> {
    if (!Types.ObjectId.isValid(setId)) {
      throw new BadRequestException("setId không hợp lệ");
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
      throw new BadRequestException("setId không hợp lệ");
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
  ): Promise<UserCardProgress> {
    if (!Types.ObjectId.isValid(cardId)) {
      throw new BadRequestException("cardId không hợp lệ");
    }

    if (dto.isMarked === undefined && dto.isCompleted === undefined) {
      throw new BadRequestException(
        "Cần ít nhất một trong isMarked hoặc isCompleted",
      );
    }

    // Verify card exists
    const card = await this.flashcardRepository.findById(cardId);
    if (!card) {
      throw new NotFoundException("Không tìm thấy thẻ");
    }

    const updateData: Partial<
      Pick<UserCardProgress, "isMarked" | "isCompleted">
    > = {};
    if (dto.isMarked !== undefined) updateData.isMarked = dto.isMarked;
    if (dto.isCompleted !== undefined) updateData.isCompleted = dto.isCompleted;

    return this.progressRepository.upsert(userId, cardId, updateData);
  }

  // ── 4. Toggle Save Set ──────────────────────────────────────────────────

  async toggleSaveSet(
    userId: string,
    setId: string,
  ): Promise<{ saved: boolean }> {
    if (!Types.ObjectId.isValid(setId)) {
      throw new BadRequestException("setId không hợp lệ");
    }
    return this.savedSetRepository.toggleSave(userId, setId);
  }
}
