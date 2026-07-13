import { OutboxWriter } from '../../src/common/events/outbox-writer';

describe('event correlation propagation', () => {
  it('preserves the request correlation id on outbox rows', async () => {
    const create = jest.fn().mockResolvedValue({});
    const writer = new OutboxWriter({ create } as any);

    await writer.append(
      {
        eventId: 'event-1',
        type: 'ExamCompleted',
        aggregateType: 'ExamAttempt',
        aggregateId: 'history-1',
        correlationId: 'request-123',
        occurredAt: new Date('2026-01-01T00:00:00.000Z'),
        version: 1,
        payload: {},
      },
      { session: {} as any },
    );

    expect(create).toHaveBeenCalledWith(
      [expect.objectContaining({ correlationId: 'request-123' })],
      expect.any(Object),
    );
  });
});
