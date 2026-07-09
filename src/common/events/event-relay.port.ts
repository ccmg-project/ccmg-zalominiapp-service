import { DomainEvent } from './domain-event';

export const EVENT_RELAY = Symbol('EVENT_RELAY');

export interface EventRelay {
  publish(event: DomainEvent): Promise<void>;
}
