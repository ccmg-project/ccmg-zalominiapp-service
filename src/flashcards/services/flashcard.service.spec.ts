import { Test, TestingModule } from '@nestjs/testing';
import { FlashcardService } from './flashcard.service';
import { FlashcardRepository } from '../repositories/flashcard.repository';
import { FlashcardSetRepository } from '../repositories/flashcard-set.repository';
import { UserFlashcardDataRepository } from '../repositories/user-flashcard-data.repository';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';

describe('FlashcardService', () => {
  let service: FlashcardService;
  let flashcardRepo: jest.Mocked<FlashcardRepository>;
  let flashcardSetRepo: jest.Mocked<FlashcardSetRepository>;
  let userFlashcardData: jest.Mocked<UserFlashcardDataRepository>;

  const userId = new Types.ObjectId().toHexString();
  const setId = new Types.ObjectId().toHexString();
  const cardId = new Types.ObjectId().toHexString();

  const mockFlashcard = {
    _id: cardId,
    setId: new Types.ObjectId(setId),
    question: 'What is OOP?',
    answer: 'Object-Oriented Programming',
    hint: 'Paradigm',
    creatorId: new Types.ObjectId(userId),
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockFlashcardSet = {
    _id: setId,
    title: 'OOP Concepts',
    subtitle: 'Learn OOP',
    difficulty: 'medium',
    creatorId: new Types.ObjectId(userId),
    isPublic: false,
    createdAt: new Date(),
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

  const mockFlashcardSetRepository = {
    create: jest.fn(),
    findById: jest.fn(),
    findByCreator: jest.fn(),
    findByIds: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };

  const mockUserFlashcardDataRepository = {
    updateCardProgress: jest.fn(),
    getCardProgress: jest.fn(),
    toggleSaveSet: jest.fn(),
    getSavedSets: jest.fn(),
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
          provide: FlashcardSetRepository,
          useValue: mockFlashcardSetRepository,
        },
        {
          provide: UserFlashcardDataRepository,
          useValue: mockUserFlashcardDataRepository,
        },
      ],
    }).compile();

    service = module.get<FlashcardService>(FlashcardService);
    flashcardRepo = module.get(FlashcardRepository);
    flashcardSetRepo = module.get(FlashcardSetRepository);
    userFlashcardData = module.get(UserFlashcardDataRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // ── createSet ──────────────────────────────────────────────────────────

  describe('createSet', () => {
    it('should create and return a new set', async () => {
      flashcardSetRepo.create.mockResolvedValue(mockFlashcardSet as any);

      const dto = { title: 'OOP Concepts', subtitle: 'Learn OOP' };
      const result = await service.createSet(userId, dto);

      expect(result).toEqual(mockFlashcardSet);
      expect(flashcardSetRepo.create).toHaveBeenCalled();
    });
  });

  // ── getMysets ──────────────────────────────────────────────────────────

  describe('getMysets', () => {
    it('should return sets created by the user', async () => {
      flashcardSetRepo.findByCreator.mockResolvedValue([
        mockFlashcardSet,
      ] as any);

      const result = await service.getMysets(userId);

      expect(result).toEqual([mockFlashcardSet]);
      expect(flashcardSetRepo.findByCreator).toHaveBeenCalledWith(userId);
    });
  });

  // ── deleteSet ──────────────────────────────────────────────────────────

  describe('deleteSet', () => {
    it('should delete set and its cards', async () => {
      flashcardSetRepo.findById.mockResolvedValue(mockFlashcardSet as any);

      await service.deleteSet(userId, setId);

      expect(flashcardRepo.deleteBySetId).toHaveBeenCalledWith(setId);
      expect(flashcardSetRepo.delete).toHaveBeenCalledWith(setId);
    });

    it('should throw ForbiddenException if not the creator', async () => {
      const otherUserId = new Types.ObjectId().toHexString();
      flashcardSetRepo.findById.mockResolvedValue(mockFlashcardSet as any);

      await expect(service.deleteSet(otherUserId, setId)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should throw NotFoundException if set not found', async () => {
      flashcardSetRepo.findById.mockResolvedValue(null);

      await expect(service.deleteSet(userId, setId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ── getCardsBySet ──────────────────────────────────────────────────────

  describe('getCardsBySet', () => {
    it('should return cards sorted by question for valid setId', async () => {
      flashcardRepo.findBySetId.mockResolvedValue([mockFlashcard] as any);

      const result = await service.getCardsBySet(setId);

      expect(result).toEqual([mockFlashcard]);
      expect(flashcardRepo.findBySetId).toHaveBeenCalledWith(setId);
    });

    it('should throw BadRequestException for invalid setId', async () => {
      await expect(service.getCardsBySet('invalid')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ── addCard ────────────────────────────────────────────────────────────

  describe('addCard', () => {
    it('should create and return a new flashcard', async () => {
      flashcardSetRepo.findById.mockResolvedValue(mockFlashcardSet as any);
      flashcardRepo.create.mockResolvedValue(mockFlashcard as any);

      const dto = {
        question: 'What is OOP?',
        answer: 'Object-Oriented Programming',
        hint: 'Paradigm',
      };
      const result = await service.addCard(userId, setId, dto);

      expect(result).toEqual(mockFlashcard);
    });

    it('should throw BadRequestException for invalid setId', async () => {
      await expect(
        service.addCard(userId, 'invalid', {
          question: 'Q',
          answer: 'A',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if set not found', async () => {
      flashcardSetRepo.findById.mockResolvedValue(null);

      await expect(
        service.addCard(userId, setId, { question: 'Q', answer: 'A' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ── updateProgress ─────────────────────────────────────────────────────

  describe('updateProgress', () => {
    it('should update and return progress for a valid card', async () => {
      const mockResult = { cardId, isMarked: true, isCompleted: false };
      flashcardRepo.findById.mockResolvedValue(mockFlashcard as any);
      userFlashcardData.updateCardProgress.mockResolvedValue(mockResult);

      const dto = { isMarked: true };
      const result = await service.updateProgress(userId, cardId, dto);

      expect(result).toEqual(mockResult);
    });

    it('should throw BadRequestException for invalid cardId', async () => {
      await expect(
        service.updateProgress(userId, 'invalid', { isMarked: true }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if both fields are undefined', async () => {
      await expect(service.updateProgress(userId, cardId, {})).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw NotFoundException if card does not exist', async () => {
      flashcardRepo.findById.mockResolvedValue(null);

      await expect(
        service.updateProgress(userId, cardId, { isCompleted: true }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ── toggleSaveSet ──────────────────────────────────────────────────────

  describe('toggleSaveSet', () => {
    it('should save a set (return saved: true)', async () => {
      userFlashcardData.toggleSaveSet.mockResolvedValue({ saved: true });

      const result = await service.toggleSaveSet(userId, setId);

      expect(result).toEqual({ saved: true });
      expect(userFlashcardData.toggleSaveSet).toHaveBeenCalledWith(
        userId,
        setId,
      );
    });

    it('should unsave a set (return saved: false)', async () => {
      userFlashcardData.toggleSaveSet.mockResolvedValue({ saved: false });

      const result = await service.toggleSaveSet(userId, setId);

      expect(result).toEqual({ saved: false });
    });

    it('should throw BadRequestException for invalid setId', async () => {
      await expect(service.toggleSaveSet(userId, 'invalid')).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
