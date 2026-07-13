import { Injectable } from '@nestjs/common';

import { DomainEvent } from './domain-event';
import { EventRelay } from './event-relay.port';
import { EventHandlerRegistry } from './event-handler.registry';

@Injectable()
export class InProcessRelay implements EventRelay {
  constructor(private readonly registry: EventHandlerRegistry) {}

  async publish(event: DomainEvent): Promise<void> {
    await this.registry.dispatch(event);
  }
}
