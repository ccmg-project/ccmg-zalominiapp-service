import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type OutboxDocument = Outbox & Document;

export enum OutboxStatus {
  PENDING = 'pending',
  DISPATCHED = 'dispatched',
  FAILED = 'failed',
}

@Schema({
  collection: 'outbox',
  timestamps: true,
})
export class Outbox {
  @Prop({ required: true, trim: true })
  eventId: string;

  @Prop({ required: true, trim: true })
  type: string;

  @Prop({ required: true, trim: true })
  aggregateType: string;

  @Prop({ required: true, trim: true })
  aggregateId: string;

  @Prop({ type: Object, required: true })
  payload: Record<string, unknown>;

  @Prop({ trim: true })
  correlationId?: string;

  @Prop({ required: true, min: 1, default: 1 })
  version: number;

  @Prop({ required: true })
  occurredAt: Date;

  @Prop({
    required: true,
    enum: Object.values(OutboxStatus),
    default: OutboxStatus.PENDING,
  })
  status: OutboxStatus;

  @Prop({ required: true, min: 0, default: 0 })
  attempts: number;

  @Prop()
  dispatchedAt?: Date;

  @Prop()
  error?: string;
}

export const OutboxSchema = SchemaFactory.createForClass(Outbox);

OutboxSchema.index({ status: 1, occurredAt: 1 });
OutboxSchema.index({ eventId: 1 }, { unique: true });
