import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { MonitoringModule } from '../monitoring/monitoring.module';
import { EVENT_RELAY } from './event-relay.port';
import { EventHandlerRegistry } from './event-handler.registry';
import { InProcessRelay } from './in-process-relay';
import { OutboxDispatcher } from './outbox-dispatcher.service';
import { OutboxMonitoringService } from './outbox-monitoring.service';
import { OutboxWriter } from './outbox-writer';
import { Outbox, OutboxSchema } from './schemas/outbox.schema';
import {
  ProcessedEvent,
  ProcessedEventSchema,
} from './schemas/processed-event.schema';

@Global()
@Module({
  imports: [
    MonitoringModule,
    MongooseModule.forFeature([
      { name: Outbox.name, schema: OutboxSchema },
      { name: ProcessedEvent.name, schema: ProcessedEventSchema },
    ]),
  ],
  providers: [
    EventHandlerRegistry,
    InProcessRelay,
    OutboxDispatcher,
    OutboxMonitoringService,
    OutboxWriter,
    {
      provide: EVENT_RELAY,
      useExisting: InProcessRelay,
    },
  ],
  exports: [EventHandlerRegistry, EVENT_RELAY, OutboxWriter],
})
export class EventsModule {}
