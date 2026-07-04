import {
  RankingEventType,
  RankingPointRules,
  TierDefinition,
} from '../interfaces/ranking.interface';
import { DEFAULT_POINT_RULES } from './ranking-defaults';
import { RankingService } from './ranking.service';

describe('RankingService point calculation', () => {
  let service: RankingService;
  let rules: RankingPointRules;

  beforeEach(() => {
    service = new RankingService(
      null as any,
      null as any,
      null as any,
      null as any,
    );
    rules = DEFAULT_POINT_RULES;
  });

  it.each([
    [49, 0],
    [50, 50],
    [69, 50],
    [70, 80],
    [89, 80],
    [90, 150],
    [99, 150],
    [100, 300],
  ])('calculates mock exam score %s as %s points', (score, points) => {
    const result = (service as any).calculateRequestedPoints(
      {
        eventType: RankingEventType.MOCK_EXAM_SUBMIT,
        metadata: { score },
      },
      rules,
    );

    expect(result).toBe(points);
  });

  it('keeps learning activity and mini game rules from the point table', () => {
    expect(
      (service as any).calculateRequestedPoints(
        { eventType: RankingEventType.DAILY_LOGIN },
        rules,
      ),
    ).toBe(10);
    expect(
      (service as any).calculateRequestedPoints(
        { eventType: RankingEventType.VIDEO_LESSON_COMPLETE },
        rules,
      ),
    ).toBe(30);
    expect(
      (service as any).calculateRequestedPoints(
        { eventType: RankingEventType.INTERACTIVE_LESSON_COMPLETE },
        rules,
      ),
    ).toBe(60);
    expect(
      (service as any).calculateRequestedPoints(
        {
          eventType: RankingEventType.CORRECT_QUESTION,
          metadata: { correctCount: 3 },
        },
        rules,
      ),
    ).toBe(6);
    expect(
      (service as any).calculateRequestedPoints(
        {
          eventType: RankingEventType.MINI_GAME_COMPLETE,
          metadata: { isFirstCompletion: true, isPerfect: true },
        },
        rules,
      ),
    ).toBe(90);
  });
});

describe('RankingService daily cap exemptions', () => {
  const baseTier: TierDefinition = {
    code: 'bronze_i',
    name: 'Bronze I',
    threshold: 0,
    order: 1,
  };

  it('does not apply daily cap to learning streak points', async () => {
    const session = {
      withTransaction: jest.fn(async (callback) => callback()),
      endSession: jest.fn(),
    };
    const connection = {
      startSession: jest.fn().mockResolvedValue(session),
    };
    const profileRepository = {
      getOrCreate: jest.fn().mockResolvedValue({
        totalPoints: 3000,
        tierCode: baseTier.code,
        tierName: baseTier.name,
        tierOrder: baseTier.order,
        tierReachedAt: new Date('2026-07-01T00:00:00.000Z'),
        lastPointEarnedAt: new Date('2026-07-01T00:00:00.000Z'),
      }),
      updateProfile: jest.fn().mockResolvedValue(undefined),
    };
    const transactionRepository = {
      findByIdempotencyKey: jest.fn().mockResolvedValue(null),
      getDailyAwardedPoints: jest.fn().mockResolvedValue(3000),
      create: jest.fn().mockResolvedValue(undefined),
    };
    const rankingConfigService = {
      getConfig: jest.fn().mockResolvedValue({
        dailyPointCap: 3000,
        tiers: [baseTier],
        pointRules: DEFAULT_POINT_RULES,
      }),
      resolveTier: jest.fn().mockReturnValue(baseTier),
    };
    const service = new RankingService(
      connection as any,
      profileRepository as any,
      transactionRepository as any,
      rankingConfigService as any,
    );

    const result = await service.awardPoints({
      userId: '69f1f4fc232883cbf57890a0',
      eventType: RankingEventType.LEARNING_STREAK,
      sourceId: '2026-07-02',
      idempotencyKey: 'learning_streak:test',
      metadata: { streakDays: 30 },
      occurredAt: new Date('2026-07-02T00:00:00.000Z'),
    });

    expect(transactionRepository.getDailyAwardedPoints).not.toHaveBeenCalled();
    expect(transactionRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        requestedPoints: 700,
        awardedPoints: 700,
        dailyCapApplied: false,
      }),
      session,
    );
    expect(result.awardedPoints).toBe(700);
    expect(result.dailyCapApplied).toBe(false);
  });

  it('still applies daily cap to normal events', async () => {
    const session = {
      withTransaction: jest.fn(async (callback) => callback()),
      endSession: jest.fn(),
    };
    const connection = {
      startSession: jest.fn().mockResolvedValue(session),
    };
    const profileRepository = {
      getOrCreate: jest.fn().mockResolvedValue({
        totalPoints: 2995,
        tierCode: baseTier.code,
        tierName: baseTier.name,
        tierOrder: baseTier.order,
        tierReachedAt: new Date('2026-07-01T00:00:00.000Z'),
        lastPointEarnedAt: new Date('2026-07-01T00:00:00.000Z'),
      }),
      updateProfile: jest.fn().mockResolvedValue(undefined),
    };
    const transactionRepository = {
      findByIdempotencyKey: jest.fn().mockResolvedValue(null),
      getDailyAwardedPoints: jest.fn().mockResolvedValue(2995),
      create: jest.fn().mockResolvedValue(undefined),
    };
    const rankingConfigService = {
      getConfig: jest.fn().mockResolvedValue({
        dailyPointCap: 3000,
        tiers: [baseTier],
        pointRules: DEFAULT_POINT_RULES,
      }),
      resolveTier: jest.fn().mockReturnValue(baseTier),
    };
    const service = new RankingService(
      connection as any,
      profileRepository as any,
      transactionRepository as any,
      rankingConfigService as any,
    );

    const result = await service.awardPoints({
      userId: '69f1f4fc232883cbf57890a0',
      eventType: RankingEventType.DAILY_LOGIN,
      sourceId: '2026-07-02',
      idempotencyKey: 'daily_login:test',
      occurredAt: new Date('2026-07-02T00:00:00.000Z'),
    });

    expect(transactionRepository.getDailyAwardedPoints).toHaveBeenCalled();
    expect(transactionRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        requestedPoints: 10,
        awardedPoints: 5,
        dailyCapApplied: true,
      }),
      session,
    );
    expect(result.awardedPoints).toBe(5);
    expect(result.dailyCapApplied).toBe(true);
  });
});
