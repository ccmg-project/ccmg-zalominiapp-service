import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';

import { MetricsService } from '../monitoring/metrics.service';
import { OutboxMonitoringService } from './outbox-monitoring.service';
import { OutboxStatus } from './schemas/outbox.schema';

describe('OutboxMonitoringService', () => {
  function chainCount(value: number) {
    return {
      exec: jest.fn().mockResolvedValue(value),
    };
  }

  it('updates outbox gauges and warns when events need attention', async () => {
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const countDocuments = jest
      .fn()
      .mockReturnValueOnce(chainCount(3))
      .mockReturnValueOnce(chainCount(1))
      .mockReturnValueOnce(chainCount(2));
    const metrics = {
      outboxPendingTotal: { set: jest.fn() },
      outboxFailedTotal: { set: jest.fn() },
      outboxAgedPendingTotal: { set: jest.fn() },
    };
    const service = new OutboxMonitoringService(
      { countDocuments } as any,
      { get: jest.fn().mockReturnValue(300_000) } as unknown as ConfigService,
      metrics as unknown as MetricsService,
    );

    await service.reportOutboxHealth();

    expect(countDocuments).toHaveBeenNthCalledWith(1, {
      status: OutboxStatus.PENDING,
    });
    expect(countDocuments).toHaveBeenNthCalledWith(2, {
      status: OutboxStatus.FAILED,
    });
    expect(countDocuments).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        status: OutboxStatus.PENDING,
        occurredAt: expect.any(Object),
      }),
    );
    expect(metrics.outboxPendingTotal.set).toHaveBeenCalledWith(3);
    expect(metrics.outboxFailedTotal.set).toHaveBeenCalledWith(1);
    expect(metrics.outboxAgedPendingTotal.set).toHaveBeenCalledWith(2);
    expect(warnSpy).toHaveBeenCalledWith(
      'Outbox requires attention: failed=1, agedPending=2',
    );

    warnSpy.mockRestore();
  });
});
