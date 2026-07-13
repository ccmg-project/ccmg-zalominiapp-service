import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Interval } from '@nestjs/schedule';
import { Model } from 'mongoose';

import { DomainEvent } from './domain-event';
import { EVENT_RELAY } from './event-relay.port';
import type { EventRelay } from './event-relay.port';
import { EventHandlerRegistry } from './event-handler.registry';
import { Outbox, OutboxDocument, OutboxStatus } from './schemas/outbox.schema';
import {
  ProcessedEvent,
  ProcessedEventDocument,
} from './schemas/processed-event.schema';

@Injectable()
export class OutboxDispatcher {
  private readonly logger = new Logger(OutboxDispatcher.name);
  private running = false;
  private lastRunAt = 0;

  constructor(
    @InjectModel(Outbox.name)
    private readonly outboxModel: Model<OutboxDocument>,
    @InjectModel(ProcessedEvent.name)
    private readonly processedEventModel: Model<ProcessedEventDocument>,
    @Inject(EVENT_RELAY)
    private readonly relay: EventRelay,
    private readonly registry: EventHandlerRegistry,
    private readonly configService: ConfigService,
  ) {}

  @Interval(1000)
  async dispatchPending(): Promise<void> {
    if (this.running) return;

    this.running = true;
    try {
      const pollIntervalMs =
        this.configService.get<number>('outbox.pollIntervalMs') ?? 5000;
      const now = Date.now();
      if (now - this.lastRunAt < pollIntervalMs) return;
      this.lastRunAt = now;

      const maxAttempts =
        this.configService.get<number>('outbox.maxAttempts') ?? 5;
      const pending = await this.outboxModel
        .find({ status: OutboxStatus.PENDING })
        .sort({ occurredAt: 1 })
        .limit(50)
        .lean()
        .exec();

      for (const eventRow of pending) {
        try {
          await this.dispatchOne(eventRow as Outbox);
          await this.outboxModel.updateOne(
            { eventId: eventRow.eventId },
            {
              $set: {
                status: OutboxStatus.DISPATCHED,
                dispatchedAt: new Date(),
                error: undefined,
              },
            },
          );
        } catch (error) {
          const attempts = (eventRow.attempts ?? 0) + 1;
          await this.outboxModel.updateOne(
            { eventId: eventRow.eventId },
            {
              $set: {
                status:
                  attempts >= maxAttempts
                    ? OutboxStatus.FAILED
                    : OutboxStatus.PENDING,
                error: error instanceof Error ? error.message : String(error),
              },
              $inc: { attempts: 1 },
            },
          );
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async dispatchOne(eventRow: Outbox): Promise<void> {
    const event: DomainEvent = {
      eventId: eventRow.eventId,
      type: eventRow.type,
      aggregateType: eventRow.aggregateType,
      aggregateId: eventRow.aggregateId,
      payload: eventRow.payload,
      correlationId: eventRow.correlationId,
      version: eventRow.version,
      occurredAt: eventRow.occurredAt,
    };

    const handlers = this.registry.getHandlers(event.type);
    for (const handler of handlers) {
      // Claim first through the unique index; duplicate claims mean this handler already processed the event.
      const claimed = await this.claimHandler(handler.id, event.eventId);
      if (!claimed) continue;

      try {
        await handler.handle(event);
      } catch (error) {
        // Release the claim on handler failure so the pending outbox event can retry cleanly.
        await this.processedEventModel
          .deleteOne({ handler: handler.id, eventId: event.eventId })
          .exec();
        throw error;
      }
    }

    if (handlers.length === 0) {
      this.logger.debug(`No handlers registered for event ${event.type}`);
      await this.relay.publish(event);
    }
  }

  private async claimHandler(
    handler: string,
    eventId: string,
  ): Promise<boolean> {
    try {
      await this.processedEventModel.create({
        handler,
        eventId,
        processedAt: new Date(),
      });
      return true;
    } catch (error) {
      if (this.isDuplicateKeyError(error)) return false;
      throw error;
    }
  }

  private isDuplicateKeyError(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code?: number }).code === 11000
      : false;
  }
}
