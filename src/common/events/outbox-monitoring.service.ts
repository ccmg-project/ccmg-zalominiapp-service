import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Interval } from '@nestjs/schedule';
import { Model } from 'mongoose';

import { Outbox, OutboxDocument, OutboxStatus } from './schemas/outbox.schema';

@Injectable()
export class OutboxMonitoringService {
  private readonly logger = new Logger(OutboxMonitoringService.name);

  constructor(
    @InjectModel(Outbox.name)
    private readonly outboxModel: Model<OutboxDocument>,
    private readonly configService: ConfigService,
  ) {}

  @Interval(60_000)
  async reportOutboxHealth(): Promise<void> {
    // This lightweight monitor surfaces stuck events without introducing a broker or metrics dependency.
    const pendingAgeAlertMs =
      this.configService.get<number>('outbox.pendingAgeAlertMs') ?? 300_000;
    const agedPendingCutoff = new Date(Date.now() - pendingAgeAlertMs);

    const [failed, agedPending] = await Promise.all([
      this.outboxModel.countDocuments({ status: OutboxStatus.FAILED }).exec(),
      this.outboxModel
        .countDocuments({
          status: OutboxStatus.PENDING,
          occurredAt: { $lte: agedPendingCutoff },
        })
        .exec(),
    ]);

    if (failed > 0 || agedPending > 0) {
      this.logger.warn(
        `Outbox requires attention: failed=${failed}, agedPending=${agedPending}`,
      );
    }
  }
}
