import { Test, TestingModule } from "@nestjs/testing";
import { FlashcardService } from "./flashcard.service";
import { FlashcardRepository } from "../repositories/flashcard.repository";
import { UserCardProgressRepository } from "../repositories/user-card-progress.repository";
import { UserSavedSetRepository } from "../repositories/user-saved-set.repository";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Types } from "mongoose";

describe("FlashcardService", () => {
  let service: FlashcardService;
  let flashcardRepo: jest.Mocked<FlashcardRepository>;
  let progressRepo: jest.Mocked<UserCardProgressRepository>;
  let savedSetRepo: jest.Mocked<UserSavedSetRepository>;

  const userId = new Types.ObjectId().toHexString();
  const setId = new Types.ObjectId().toHexString();
  const cardId = new Types.ObjectId().toHexString();

  const mockFlashcard = {
    _id: cardId,
    setId: new Types.ObjectId(setId),
    question: "What is OOP?",
    answer: "Object-Oriented Programming",
    hint: "Paradigm",
    creatorId: new Types.ObjectId(userId),
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockProgress = {
    _id: new Types.ObjectId().toHexString(),
    userId: new Types.ObjectId(userId),
    cardId: new Types.ObjectId(cardId),
    isMarked: true,
    isCompleted: false,
    updatedAt: new Date(),
  };

  const mockFlashcardRepository = {
    create: jest.fn(),
    findBySetId: jest.fn(),
    findById: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    deleteBySetId: jest.fn(),
  };

  const mockProgressRepository = {
    upsert: jest.fn(),
    findByUserAndSet: jest.fn(),
    deleteByCardIds: jest.fn(),
  };

  const mockSavedSetRepository = {
    toggleSave: jest.fn(),
    findByUser: jest.fn(),
    isSaved: jest.fn(),
    deleteBySetId: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FlashcardService,
        {
          provide: FlashcardRepository,
          useValue: mockFlashcardRepository,
        },
        {
          provide: UserCardProgressRepository,
          useValue: mockProgressRepository,
        },
        {
          provide: UserSavedSetRepository,
          useValue: mockSavedSetRepository,
        },
      ],
    }).compile();

    service = module.get<FlashcardService>(FlashcardService);
    flashcardRepo = module.get(FlashcardRepository);
    progressRepo = module.get(UserCardProgressRepository);
    savedSetRepo = module.get(UserSavedSetRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // ── getCardsBySet ──────────────────────────────────────────────────────

  describe("getCardsBySet", () => {
    it("should return cards sorted by question for valid setId", async () => {
      const mockCards = [mockFlashcard];
      flashcardRepo.findBySetId.mockResolvedValue(mockCards as any);

      const result = await service.getCardsBySet(setId);

      expect(result).toEqual(mockCards);
      expect(flashcardRepo.findBySetId).toHaveBeenCalledWith(setId);
    });

    it("should throw BadRequestException for invalid setId", async () => {
      await expect(service.getCardsBySet("invalid")).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ── addCard ────────────────────────────────────────────────────────────

  describe("addCard", () => {
    it("should create and return a new flashcard", async () => {
      flashcardRepo.create.mockResolvedValue(mockFlashcard as any);

      const dto = {
        question: "What is OOP?",
        answer: "Object-Oriented Programming",
        hint: "Paradigm",
      };
      const result = await service.addCard(userId, setId, dto);

      expect(result).toEqual(mockFlashcard);
      expect(flashcardRepo.create).toHaveBeenCalledWith({
        ...dto,
        setId: new Types.ObjectId(setId),
        creatorId: new Types.ObjectId(userId),
      });
    });

    it("should throw BadRequestException for invalid setId", async () => {
      await expect(
        service.addCard(userId, "invalid", {
          question: "Q",
          answer: "A",
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ── updateProgress ─────────────────────────────────────────────────────

  describe("updateProgress", () => {
    it("should upsert and return progress for a valid card", async () => {
      flashcardRepo.findById.mockResolvedValue(mockFlashcard as any);
      progressRepo.upsert.mockResolvedValue(mockProgress as any);

      const dto = { isMarked: true };
      const result = await service.updateProgress(userId, cardId, dto);

      expect(result).toEqual(mockProgress);
      expect(progressRepo.upsert).toHaveBeenCalledWith(userId, cardId, {
        isMarked: true,
      });
    });

    it("should throw BadRequestException for invalid cardId", async () => {
      await expect(
        service.updateProgress(userId, "invalid", { isMarked: true }),
      ).rejects.toThrow(BadRequestException);
    });

    it("should throw BadRequestException if both fields are undefined", async () => {
      await expect(service.updateProgress(userId, cardId, {})).rejects.toThrow(
        BadRequestException,
      );
    });

    it("should throw NotFoundException if card does not exist", async () => {
      flashcardRepo.findById.mockResolvedValue(null);

      await expect(
        service.updateProgress(userId, cardId, { isCompleted: true }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ── toggleSaveSet ──────────────────────────────────────────────────────

  describe("toggleSaveSet", () => {
    it("should save a set (return saved: true)", async () => {
      savedSetRepo.toggleSave.mockResolvedValue({ saved: true });

      const result = await service.toggleSaveSet(userId, setId);

      expect(result).toEqual({ saved: true });
      expect(savedSetRepo.toggleSave).toHaveBeenCalledWith(userId, setId);
    });

    it("should unsave a set (return saved: false)", async () => {
      savedSetRepo.toggleSave.mockResolvedValue({ saved: false });

      const result = await service.toggleSaveSet(userId, setId);

      expect(result).toEqual({ saved: false });
    });

    it("should throw BadRequestException for invalid setId", async () => {
      await expect(service.toggleSaveSet(userId, "invalid")).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
