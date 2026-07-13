import { EXAM_COMPLETED_EVENT } from 'src/modules/exams/public-api';
import { RankingEventType } from '../interfaces/ranking.interface';
import { OnExamCompletedHandler } from './on-exam-completed.handler';

describe('OnExamCompletedHandler', () => {
  const registry = { register: jest.fn() };
  const rankingService = { awardPoints: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    rankingService.awardPoints.mockResolvedValue(undefined);
  });

  function buildHandler() {
    return new OnExamCompletedHandler(registry as any, rankingService as any);
  }

  it('awards submit and correct-question points for custom exam completion', async () => {
    const occurredAt = new Date('2026-07-10T04:30:46.995Z');
    const handler = buildHandler();

    await handler.handle({
      eventId: 'event-1',
      type: EXAM_COMPLETED_EVENT,
      aggregateType: 'ExamAttempt',
      aggregateId: 'history-1',
      version: 1,
      occurredAt,
      payload: {
        userId: 'user-1',
        examId: 'custom-exam-1',
        historyId: 'history-1',
        examType: 'custom',
        score: 50,
        correctQuestions: 20,
        totalQuestions: 40,
        isPassed: false,
      },
    });

    expect(rankingService.awardPoints).toHaveBeenCalledTimes(2);
    expect(rankingService.awardPoints).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        eventType: RankingEventType.MOCK_EXAM_SUBMIT,
        idempotencyKey: 'exam_submit:history-1',
      }),
    );
    expect(rankingService.awardPoints).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        eventType: RankingEventType.CORRECT_QUESTION,
        idempotencyKey: 'custom_exam_correct_questions:history-1',
        metadata: expect.objectContaining({
          type: 'custom',
          correctCount: 20,
        }),
      }),
    );
  });

  it('does not award custom correct-question points for standard exam completion', async () => {
    const handler = buildHandler();

    await handler.handle({
      eventId: 'event-2',
      type: EXAM_COMPLETED_EVENT,
      aggregateType: 'ExamAttempt',
      aggregateId: 'history-2',
      version: 1,
      occurredAt: new Date('2026-07-10T04:30:46.995Z'),
      payload: {
        userId: 'user-1',
        examId: 'exam-1',
        historyId: 'history-2',
        examType: 'standard',
        score: 50,
        correctQuestions: 20,
        totalQuestions: 40,
        isPassed: false,
      },
    });

    expect(rankingService.awardPoints).toHaveBeenCalledTimes(1);
    expect(rankingService.awardPoints).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: RankingEventType.MOCK_EXAM_SUBMIT,
      }),
    );
  });
});
