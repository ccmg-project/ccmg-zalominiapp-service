import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model } from 'mongoose';

import { getCorrelationId } from '../cls';
import { DomainEvent } from './domain-event';
import { Outbox, OutboxDocument, OutboxStatus } from './schemas/outbox.schema';

@Injectable()
export class OutboxWriter {
  constructor(
    @InjectModel(Outbox.name)
    private readonly outboxModel: Model<OutboxDocument>,
  ) {}

  async append(
    event: DomainEvent<Record<string, unknown>>,
    options: { session: ClientSession },
  ): Promise<void> {
    // Use the caller's Mongo session so the domain write and outbox row commit atomically.
    await this.outboxModel.create(
      [
        {
          ...event,
          correlationId: event.correlationId ?? getCorrelationId(),
          status: OutboxStatus.PENDING,
          attempts: 0,
        },
      ],
      { session: options.session },
    );
  }
}
