import { Injectable } from '@nestjs/common';

import { DomainEvent, DomainEventHandler } from './domain-event';

@Injectable()
export class EventHandlerRegistry {
  private readonly handlers = new Map<string, DomainEventHandler[]>();

  register(handler: DomainEventHandler): void {
    const handlers = this.handlers.get(handler.type) ?? [];
    if (!handlers.some((existing) => existing.id === handler.id)) {
      handlers.push(handler);
      this.handlers.set(handler.type, handlers);
    }
  }

  getHandlers(eventType: string): DomainEventHandler[] {
    return [...(this.handlers.get(eventType) ?? [])];
  }

  async dispatch(event: DomainEvent): Promise<void> {
    for (const handler of this.getHandlers(event.type)) {
      await handler.handle(event);
    }
  }
}
