export interface DomainEvent<TPayload = unknown> {
  eventId: string;
  type: string;
  occurredAt: Date;
  aggregateType: string;
  aggregateId: string;
  correlationId?: string;
  version: number;
  payload: TPayload;
}

export type DomainEventHandler<TEvent extends DomainEvent = DomainEvent> = {
  id: string;
  type: TEvent['type'];
  handle(event: TEvent): Promise<void> | void;
};
