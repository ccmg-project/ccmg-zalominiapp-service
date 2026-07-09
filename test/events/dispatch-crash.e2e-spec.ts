import { OutboxDispatcher } from '../../src/common/events/outbox-dispatcher.service';
import { OutboxStatus } from '../../src/common/events/schemas/outbox.schema';

describe('outbox dispatch crash handling', () => {
  it('releases the processed_events claim and leaves the event retryable', async () => {
    const handlerError = new Error('handler crashed');
    const handler = {
      id: 'ranking.onExamCompleted',
      type: 'ExamCompleted',
      handle: jest.fn().mockRejectedValue(handlerError),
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
    const deleteOneExec = jest.fn().mockResolvedValue({});
    const processedEventModel = {
      create: jest.fn().mockResolvedValue({}),
      deleteOne: jest.fn().mockReturnValue({ exec: deleteOneExec }),
    };
    const dispatcher = new OutboxDispatcher(
      outboxModel as any,
      processedEventModel as any,
      { publish: jest.fn() },
      { getHandlers: jest.fn().mockReturnValue([handler]) } as any,
      {
        get: jest.fn((key: string) => (key === 'outbox.maxAttempts' ? 5 : 0)),
      } as any,
    );

    await dispatcher.dispatchPending();

    expect(processedEventModel.deleteOne).toHaveBeenCalledWith({
      handler: handler.id,
      eventId: 'event-1',
    });
    expect(outboxModel.updateOne).toHaveBeenCalledWith(
      { eventId: 'event-1' },
      expect.objectContaining({
        $set: expect.objectContaining({
          status: OutboxStatus.PENDING,
          error: handlerError.message,
        }),
        $inc: { attempts: 1 },
      }),
    );
  });
});
