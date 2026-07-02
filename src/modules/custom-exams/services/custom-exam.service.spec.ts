import { BadRequestException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';

jest.mock('src/modules/questions/services/question.service', () => ({
  QuestionService: class QuestionService {},
}));

import { ExamHistory } from '../../exams/schemas/exam-history.schema';
import { ExamCategory } from '../../exams/schemas/exam.schema';
import { ExamScoringService } from '../../exams/services/exam-scoring.service';
import { Question } from '../../questions/schemas/question.schema';
import { QuestionService } from '../../questions/services/question.service';
import { RankingEventType } from '../../ranking/interfaces/ranking.interface';
import { RankingService } from '../../ranking/services/ranking.service';
import { WrongQuestionsService } from '../../wrong-questions/services/wrong-questions.service';
import { CustomExam } from '../schemas/custom-exam.schema';
import { CustomExamService } from './custom-exam.service';

type QuestionAggregateStage = {
  $sample?: {
    size?: number;
  };
};

type QueryMock<T> = {
  exec: jest.Mock<Promise<T>, []>;
};

type QuestionModelMock = {
  aggregate: jest.Mock<
    QueryMock<{ _id: Types.ObjectId }[]>,
    [QuestionAggregateStage[]]
  >;
  find: jest.Mock<QueryMock<unknown[]>, []>;
};

type CustomExamModelMock = jest.Mock & {
  exists: jest.Mock<QueryMock<unknown | null>, [Record<string, unknown>]>;
  findOne: jest.Mock;
  findOneAndDelete: jest.Mock;
  deleteOne: jest.Mock<
    QueryMock<{ deletedCount: number }>,
    [Record<string, unknown>]
  >;
};

describe('CustomExamService', () => {
  let service: CustomExamService;
  let questionModel: QuestionModelMock;
  let examHistoryModel: jest.Mock;
  let customExamModel: CustomExamModelMock;
  let examScoringService: { scoreSubmission: jest.Mock };
  let wrongQuestionsService: { addWrongQuestions: jest.Mock };
  let rankingService: { awardPoints: jest.Mock };

  function mockQuestionFind(ids: Types.ObjectId[]) {
    questionModel.find.mockImplementation(() => ({
      exec: jest.fn().mockResolvedValue(
        ids.map((id) => ({
          _id: id,
          toObject: () => ({ _id: id, id: id.toString(), options: [] }),
        })),
      ),
    }));
  }

  beforeEach(async () => {
    questionModel = {
      aggregate: jest.fn(),
      find: jest.fn(),
    };
    examHistoryModel = jest.fn();
    customExamModel = jest.fn().mockImplementation((payload) => ({
      ...payload,
      _id: new Types.ObjectId(),
      save: jest.fn().mockResolvedValue({
        ...payload,
        _id: new Types.ObjectId(),
      }),
    })) as CustomExamModelMock;
    customExamModel.exists = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    customExamModel.findOne = jest.fn();
    customExamModel.findOneAndDelete = jest.fn();
    customExamModel.deleteOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ deletedCount: 1 }),
    });
    examScoringService = {
      scoreSubmission: jest.fn(),
    };
    wrongQuestionsService = {
      addWrongQuestions: jest.fn(),
    };
    rankingService = {
      awardPoints: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CustomExamService,
        {
          provide: ExamScoringService,
          useValue: examScoringService,
        },
        {
          provide: getModelToken(Question.name),
          useValue: questionModel,
        },
        {
          provide: getModelToken(ExamHistory.name),
          useValue: examHistoryModel,
        },
        {
          provide: getModelToken(CustomExam.name),
          useValue: customExamModel,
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
          provide: RankingService,
          useValue: rankingService,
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

    questionModel.aggregate.mockImplementation((pipeline) => {
      callCount++;
      const sampleStage = pipeline.find((stage) => stage.$sample);
      const size = sampleStage?.$sample?.size || 1;
      const ids = Array.from({ length: size }, () => new Types.ObjectId());
      selectedIds.push(...ids);

      return {
        exec: jest.fn().mockResolvedValue(ids.map((_id) => ({ _id }))),
      };
    });
    mockQuestionFind(selectedIds);

    const result = await service.create(userId, dto);

    expect(customExamModel.exists).toHaveBeenCalledWith({
      userId: new Types.ObjectId(userId),
    });
    expect(customExamModel).toHaveBeenCalledWith(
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

    questionModel.aggregate.mockReturnValue({
      exec: jest.fn().mockResolvedValue([]),
    });

    await expect(service.create(userId, dto)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('throws when user already has a custom exam', async () => {
    const userId = new Types.ObjectId().toHexString();
    customExamModel.exists.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
    });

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

    questionModel.aggregate.mockImplementation((pipeline) => {
      callCount++;
      const sampleStage = pipeline.find((stage) => stage.$sample);
      const size = sampleStage?.$sample?.size || 20;
      const ids = Array.from({ length: size }, () => new Types.ObjectId());
      selectedIds.push(...ids);

      return {
        exec: jest.fn().mockResolvedValue(ids.map((_id) => ({ _id }))),
      };
    });
    mockQuestionFind(selectedIds);

    const result = await service.create(userId, dto);

    expect(customExamModel).toHaveBeenCalledWith(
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
    customExamModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: customExamId,
        name: 'Custom session',
        category: ExamCategory.CHUYEN_MON,
        questionOrder: questionIds.map((id) => new Types.ObjectId(id)),
      }),
    });

    questionModel.find.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(
            questionIds.map((id, index) => ({
              _id: new Types.ObjectId(id),
              topicNumber: index < 20 ? 13 : 14,
            })),
          ),
        }),
      }),
    });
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
    examHistoryModel.mockImplementation(() => savedHistory);

    const result = await service.submit(userId, {
      name: 'Custom session',
      category: ExamCategory.CHUYEN_MON,
      questionOrder: questionIds,
      userAnswers: [{ questionId: questionIds[0], chosenOption: 'A' }],
      timeTakenSeconds: 300,
    });

    expect(examHistoryModel).toHaveBeenCalledWith(
      expect.objectContaining({
        examId: customExamId,
        examName: 'Custom session',
        type: 'custom',
        category: ExamCategory.CHUYEN_MON,
        timeTakenSeconds: 300,
      }),
    );
    expect(savedHistory.save).toHaveBeenCalled();
    expect(wrongQuestionsService.addWrongQuestions).toHaveBeenCalled();
    expect(customExamModel.deleteOne).toHaveBeenCalledWith({
      _id: customExamId,
      userId: new Types.ObjectId(userId),
    });
    expect(rankingService.awardPoints).toHaveBeenCalledTimes(2);
    expect(rankingService.awardPoints).toHaveBeenCalledWith(
      expect.objectContaining({
        userId,
        eventType: RankingEventType.MOCK_EXAM_SUBMIT,
        sourceId: historyId.toString(),
        idempotencyKey: `custom_exam_submit:${historyId.toString()}`,
        metadata: expect.objectContaining({
          examId: customExamId.toString(),
          score: 50,
          correctQuestions: 20,
          totalQuestions: 40,
          isPassed: false,
        }),
      }),
    );
    expect(rankingService.awardPoints).toHaveBeenCalledWith(
      expect.objectContaining({
        userId,
        eventType: RankingEventType.CORRECT_QUESTION,
        sourceId: historyId.toString(),
        idempotencyKey: `custom_exam_correct_questions:${historyId.toString()}`,
        metadata: expect.objectContaining({
          examId: customExamId.toString(),
          historyId: historyId.toString(),
          type: 'custom',
          correctCount: 20,
          totalQuestions: 40,
        }),
      }),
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
