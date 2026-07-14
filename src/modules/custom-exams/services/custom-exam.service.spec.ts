import { BadRequestException } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';

jest.mock('src/modules/questions/services/question.service', () => ({
  QuestionService: class QuestionService {},
}));

import { ExamCategory } from 'src/modules/exams/public-api';
import { ExamScoringService } from 'src/modules/exams/public-api';
import { EXAM_COMPLETED_EVENT } from '../../exams/public-api';
import {
  QuestionLanguage,
  QuestionService,
} from 'src/modules/questions/public-api';
import { WrongQuestionsService } from 'src/modules/wrong-questions/public-api';
import { CustomExamRepository } from '../repositories/custom-exam.repository';
import { CustomExamService } from './custom-exam.service';
import { OutboxWriter } from 'src/common/events';

type CustomExamRepositoryMock = {
  existsByUserIdAndCategory: jest.Mock;
  createCustomExam: jest.Mock;
  pickRandomActiveQuestionIdsByTopics: jest.Mock;
  findQuestionsByIds: jest.Mock;
  findByUserIdAndCategory: jest.Mock;
  findActiveQuestionTopicsByIds: jest.Mock;
  createExamHistory: jest.Mock;
  deleteByIdAndUserId: jest.Mock;
  deleteByUserIdAndCategory: jest.Mock;
  deleteManyByUserId: jest.Mock;
};

describe('CustomExamService', () => {
  let service: CustomExamService;
  let customExamRepository: CustomExamRepositoryMock;
  let examScoringService: { scoreSubmission: jest.Mock };
  let wrongQuestionsService: { addWrongQuestions: jest.Mock };
  let outboxWriter: { append: jest.Mock };
  let mongoSession: { withTransaction: jest.Mock; endSession: jest.Mock };

  function mockQuestionFind() {
    customExamRepository.findQuestionsByIds.mockImplementation(
      async (ids: Types.ObjectId[]) =>
        ids.map((id) => ({
          _id: id,
          toObject: () => ({ _id: id, id: id.toString(), options: [] }),
        })),
    );
  }

  beforeEach(async () => {
    customExamRepository = {
      existsByUserIdAndCategory: jest.fn().mockResolvedValue(false),
      createCustomExam: jest.fn().mockImplementation(async (payload) => ({
        ...payload,
        _id: new Types.ObjectId(),
      })),
      pickRandomActiveQuestionIdsByTopics: jest.fn(),
      findQuestionsByIds: jest.fn(),
      findByUserIdAndCategory: jest.fn(),
      findActiveQuestionTopicsByIds: jest.fn(),
      createExamHistory: jest.fn(),
      deleteByIdAndUserId: jest.fn().mockResolvedValue(undefined),
      deleteByUserIdAndCategory: jest.fn(),
      deleteManyByUserId: jest.fn(),
    };
    examScoringService = {
      scoreSubmission: jest.fn(),
    };
    wrongQuestionsService = {
      addWrongQuestions: jest.fn(),
    };
    outboxWriter = {
      append: jest.fn().mockResolvedValue(undefined),
    };
    mongoSession = {
      withTransaction: jest.fn(async (callback) => callback()),
      endSession: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CustomExamService,
        {
          provide: CustomExamRepository,
          useValue: customExamRepository,
        },
        {
          provide: ExamScoringService,
          useValue: examScoringService,
        },
        {
          provide: QuestionService,
          useValue: {
            appendPresignedUrls: jest.fn(async (questions) => questions),
          },
        },
        {
          provide: WrongQuestionsService,
          useValue: wrongQuestionsService,
        },
        {
          provide: OutboxWriter,
          useValue: outboxWriter,
        },
        {
          provide: getConnectionToken(),
          useValue: {
            startSession: jest.fn().mockResolvedValue(mongoSession),
          },
        },
      ],
    }).compile();

    service = module.get<CustomExamService>(CustomExamService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('creates a persisted CO_SO custom exam with 40 questions', async () => {
    const userId = new Types.ObjectId().toHexString();
    const dto = {
      name: 'De thi Co So',
      category: ExamCategory.CO_SO,
      time: 40,
    };
    const selectedIds: Types.ObjectId[] = [];
    let callCount = 0;

    customExamRepository.pickRandomActiveQuestionIdsByTopics.mockImplementation(
      (_category, _topicNumbers, count) => {
        callCount++;
        const ids = Array.from({ length: count }, () => new Types.ObjectId());
        selectedIds.push(...ids);

        return Promise.resolve(ids);
      },
    );
    mockQuestionFind();

    const result = await service.create(userId, dto);

    expect(customExamRepository.existsByUserIdAndCategory).toHaveBeenCalledWith(
      new Types.ObjectId(userId),
      ExamCategory.CO_SO,
    );
    expect(customExamRepository.createCustomExam).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: new Types.ObjectId(userId),
        name: 'De thi Co So',
        category: ExamCategory.CO_SO,
        time: 40,
        status: 'active',
      }),
    );
    expect(result.id).toBeDefined();
    expect(result.questions).toHaveLength(40);
    expect(result.questionOrder).toHaveLength(40);
    expect(result.questions[0].order).toBe(1);
    expect(result.questions[39].order).toBe(40);
    expect(callCount).toBe(14);
  });

  it('throws when there are not enough active questions', async () => {
    const userId = new Types.ObjectId().toHexString();
    const dto = {
      name: 'De thi Co So',
      category: ExamCategory.CO_SO,
    };

    customExamRepository.pickRandomActiveQuestionIdsByTopics.mockResolvedValue(
      [],
    );

    await expect(service.create(userId, dto)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('throws when user already has a custom exam in the same category', async () => {
    const userId = new Types.ObjectId().toHexString();
    customExamRepository.existsByUserIdAndCategory.mockResolvedValue(true);

    await expect(
      service.create(userId, {
        name: 'De thi Co So',
        category: ExamCategory.CO_SO,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates a persisted CHUYEN_MON custom exam with 40 questions', async () => {
    const userId = new Types.ObjectId().toHexString();
    const dto = {
      category: ExamCategory.CHUYEN_MON,
    };
    const selectedIds: Types.ObjectId[] = [];
    let callCount = 0;

    customExamRepository.pickRandomActiveQuestionIdsByTopics.mockImplementation(
      (_category, _topicNumbers, count) => {
        callCount++;
        const ids = Array.from({ length: count }, () => new Types.ObjectId());
        selectedIds.push(...ids);

        return Promise.resolve(ids);
      },
    );
    mockQuestionFind();

    const result = await service.create(userId, dto);

    expect(customExamRepository.createCustomExam).toHaveBeenCalledWith(
      expect.objectContaining({
        name: expect.stringMatching(
          /^Bài thi tạo lúc \d{2}:\d{2} ngày \d{2}\/\d{2}\/\d{4}$/,
        ),
        time: 120,
      }),
    );
    expect(result.name).toMatch(
      /^Bài thi tạo lúc \d{2}:\d{2} ngày \d{2}\/\d{2}\/\d{4}$/,
    );
    expect(result.time).toBe(120);
    expect(result.questions).toHaveLength(40);
    expect(result.questionOrder).toHaveLength(40);
    expect(callCount).toBe(2);
  });

  it('filters generated questions by requested language', async () => {
    const userId = new Types.ObjectId().toHexString();
    const dto = {
      category: ExamCategory.CHUYEN_MON,
    };
    const selectedIds: Types.ObjectId[] = [];

    customExamRepository.pickRandomActiveQuestionIdsByTopics.mockImplementation(
      (_category, _topicNumbers, count) => {
        const ids = Array.from({ length: count }, () => new Types.ObjectId());
        selectedIds.push(...ids);

        return Promise.resolve(ids);
      },
    );
    mockQuestionFind();

    await service.create(userId, dto, QuestionLanguage.EN);

    for (const call of customExamRepository.pickRandomActiveQuestionIdsByTopics
      .mock.calls) {
      expect(call[4]).toBe(QuestionLanguage.EN);
    }
  });

  it('submits a custom exam directly into exam history', async () => {
    const userId = new Types.ObjectId().toHexString();
    const questionIds = Array.from({ length: 40 }, () =>
      new Types.ObjectId().toString(),
    );
    const historyId = new Types.ObjectId();
    const customExamId = new Types.ObjectId();
    const savedHistory = {
      _id: historyId,
      examName: 'Custom session',
      save: jest.fn().mockResolvedValue(undefined),
    };
    customExamRepository.findByUserIdAndCategory.mockResolvedValue({
      _id: customExamId,
      name: 'Custom session',
      category: ExamCategory.CHUYEN_MON,
      questionOrder: questionIds.map((id) => new Types.ObjectId(id)),
    });

    customExamRepository.findActiveQuestionTopicsByIds.mockResolvedValue(
      questionIds.map((id, index) => ({
        _id: new Types.ObjectId(id),
        topicNumber: index < 20 ? 13 : 14,
      })),
    );
    examScoringService.scoreSubmission.mockResolvedValue({
      score: 50,
      correctCount: 20,
      totalQuestions: 40,
      isPassed: false,
      evaluatedAnswers: [
        {
          questionId: new Types.ObjectId(questionIds[0]),
          chosenOption: 'A',
          isCorrect: false,
          questionSnapshot: {
            content: 'Question',
            options: [],
          },
        },
      ],
      targetQuestionIds: questionIds.map((id) => new Types.ObjectId(id)),
      targetQuestionIdSet: new Set(questionIds),
    });
    customExamRepository.createExamHistory.mockResolvedValue(savedHistory);

    const result = await service.submit(userId, {
      name: 'Custom session',
      category: ExamCategory.CHUYEN_MON,
      questionOrder: questionIds,
      userAnswers: [{ questionId: questionIds[0], chosenOption: 'A' }],
      timeTakenSeconds: 300,
    });

    expect(customExamRepository.findByUserIdAndCategory).toHaveBeenCalledWith(
      new Types.ObjectId(userId),
      ExamCategory.CHUYEN_MON,
    );
    expect(customExamRepository.createExamHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        examId: customExamId,
        examName: 'Custom session',
        type: 'custom',
        category: ExamCategory.CHUYEN_MON,
        timeTakenSeconds: 300,
      }),
      { session: mongoSession },
    );
    expect(wrongQuestionsService.addWrongQuestions).toHaveBeenCalled();
    expect(customExamRepository.deleteByIdAndUserId).toHaveBeenCalledWith(
      customExamId,
      new Types.ObjectId(userId),
      { session: mongoSession },
    );
    expect(outboxWriter.append).toHaveBeenCalledWith(
      expect.objectContaining({
        type: EXAM_COMPLETED_EVENT,
        aggregateType: 'ExamAttempt',
        aggregateId: historyId.toString(),
        payload: expect.objectContaining({
          userId,
          examId: customExamId.toString(),
          historyId: historyId.toString(),
          examType: 'custom',
          score: 50,
          correctQuestions: 20,
          totalQuestions: 40,
          isPassed: false,
        }),
      }),
      { session: mongoSession },
    );
    expect(result).toEqual(
      expect.objectContaining({
        examId: customExamId.toString(),
        historyId: historyId.toString(),
        examName: 'Custom session',
        type: 'custom',
        score: 50,
      }),
    );
  });
});
