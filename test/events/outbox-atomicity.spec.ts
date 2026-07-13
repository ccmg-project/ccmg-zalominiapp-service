import { OutboxWriter } from '../../src/common/events/outbox-writer';
import { OutboxStatus } from '../../src/common/events/schemas/outbox.schema';

describe('outbox atomicity', () => {
  it('writes events with the caller Mongo session', async () => {
    const create = jest.fn().mockResolvedValue({});
    const writer = new OutboxWriter({ create } as any);
    const session = { id: 'session-1' } as any;

    await writer.append(
      {
        eventId: 'event-1',
        type: 'ExamCompleted',
        aggregateType: 'ExamAttempt',
        aggregateId: 'history-1',
        occurredAt: new Date('2026-01-01T00:00:00.000Z'),
        version: 1,
        payload: { historyId: 'history-1' },
      },
      { session },
    );

    expect(create).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          eventId: 'event-1',
          status: OutboxStatus.PENDING,
          attempts: 0,
        }),
      ],
      { session },
    );
  });
});
