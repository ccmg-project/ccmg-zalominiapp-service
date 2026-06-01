import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { BadRequestException } from '@nestjs/common';
import { CustomExamService } from './custom-exam.service';
import { CustomExamRepository } from '../repositories/custom-exam.repository';
import { Question } from '../../question/schemas/question.schema';
import { ExamCategory, ExamStatus } from '../../exams/schemas/exam.schema';

describe('CustomExamService - Generation Logic', () => {
  let service: CustomExamService;
  let repository: jest.Mocked<CustomExamRepository>;

  const mockCustomExamRepository = {
    create: jest.fn(),
  };

  // Helper to create a mongoose aggregate mock
  const createMockAggregate = (resolvedValue: any[]) => {
    const mock = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(resolvedValue),
    });
    return mock;
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CustomExamService,
        {
          provide: CustomExamRepository,
          useValue: mockCustomExamRepository,
        },
        {
          provide: getModelToken(Question.name),
          useValue: {
            aggregate: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<CustomExamService>(CustomExamService);
    repository = module.get(CustomExamRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('create (CO_SO)', () => {
    it('should correctly select 40 questions based on Co So formula', async () => {
      const userId = new Types.ObjectId().toHexString();
      const dto = {
        name: 'Đề thi Cơ sở',
        category: ExamCategory.CO_SO,
        time: 40,
      };

      // Mock aggregate to return requested counts for each call
      const mockQuestionModel = service['questionModel'] as any;
      let callCount = 0;

      mockQuestionModel.aggregate.mockImplementation(() => {
        callCount++;
        let size = 1;
        if (callCount > 12 && callCount === 13) {
          // Lượt 2: 14 câu ưu tiên
          size = 14;
        } else if (callCount > 12 && callCount === 14) {
          // Lượt 3: 14 câu còn lại
          size = 14;
        }

        const ids = Array.from({ length: size }, () => ({
          _id: new Types.ObjectId(),
        }));

        return {
          exec: jest.fn().mockResolvedValue(ids),
        };
      });

      // Mock repository response
      repository.create.mockImplementation(async (examData) => examData as any);

      const result = await service.create(userId, dto);

      // Verify repository.create is called with correct counts
      expect(result.questions).toHaveLength(40);
      expect(result.questions[0].order).toBe(1);
      expect(result.questions[39].order).toBe(40);
      expect(repository.create).toHaveBeenCalled();

      // Check if aggregation was called 14 times (12 times for mandatory, 1 time for priority, 1 time for remaining)
      expect(callCount).toBe(14);
    });

    it('should throw BadRequestException if database does not have enough active questions', async () => {
      const userId = new Types.ObjectId().toHexString();
      const dto = {
        name: 'Đề thi Cơ sở',
        category: ExamCategory.CO_SO,
      };

      // Mock aggregate to return fewer questions than requested
      const mockQuestionModel = service['questionModel'] as any;
      mockQuestionModel.aggregate.mockReturnValue({
        exec: jest.fn().mockResolvedValue([]), // Return empty array (0 questions)
      });

      await expect(service.create(userId, dto)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('create (CHUYEN_MON)', () => {
    it('should correctly select 40 questions (50% CD13 + 50% CD14)', async () => {
      const userId = new Types.ObjectId().toHexString();
      const dto = {
        name: 'Đề thi Chuyên môn',
        category: ExamCategory.CHUYEN_MON,
      };

      const mockQuestionModel = service['questionModel'] as any;
      let callCount = 0;

      mockQuestionModel.aggregate.mockImplementation(() => {
        callCount++;
        // 20 questions for each CD
        const ids = Array.from({ length: 20 }, () => ({
          _id: new Types.ObjectId(),
        }));

        return {
          exec: jest.fn().mockResolvedValue(ids),
        };
      });

      repository.create.mockImplementation(async (examData) => examData as any);

      const result = await service.create(userId, dto);

      expect(result.questions).toHaveLength(40);
      expect(result.questions[0].order).toBe(1);
      expect(result.questions[39].order).toBe(40);
      expect(callCount).toBe(2); // 1 for CD13, 1 for CD14
      expect(repository.create).toHaveBeenCalled();
    });
  });
});
