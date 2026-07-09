import { OutboxDispatcher } from '../../src/common/events/outbox-dispatcher.service';
import { OutboxStatus } from '../../src/common/events/schemas/outbox.schema';

describe('outbox dispatch deduplication', () => {
  it('does not invoke a handler when processed_events already has the claim', async () => {
    const handler = {
      id: 'ranking.onExamCompleted',
      type: 'ExamCompleted',
      handle: jest.fn(),
    };
    const outboxModel = {
      find: jest.fn(() => ({
        sort: jest.fn(() => ({
          limit: jest.fn(() => ({
            lean: jest.fn(() => ({
              exec: jest.fn().mockResolvedValue([
                {
                  eventId: 'event-1',
                  type: 'ExamCompleted',
                  aggregateType: 'ExamAttempt',
                  aggregateId: 'history-1',
                  payload: {},
                  version: 1,
                  occurredAt: new Date(),
                  status: OutboxStatus.PENDING,
                  attempts: 0,
                },
              ]),
            })),
          })),
        })),
      })),
      updateOne: jest.fn().mockResolvedValue({}),
    };
    const processedEventModel = {
      create: jest.fn().mockRejectedValue({ code: 11000 }),
      deleteOne: jest.fn(),
    };
    const dispatcher = new OutboxDispatcher(
      outboxModel as any,
      processedEventModel as any,
      { publish: jest.fn() },
      { getHandlers: jest.fn().mockReturnValue([handler]) } as any,
      { get: jest.fn().mockReturnValue(0) } as any,
    );

    await dispatcher.dispatchPending();

    expect(handler.handle).not.toHaveBeenCalled();
    expect(outboxModel.updateOne).toHaveBeenCalledWith(
      { eventId: 'event-1' },
      expect.objectContaining({
        $set: expect.objectContaining({ status: OutboxStatus.DISPATCHED }),
      }),
    );
  });
});
