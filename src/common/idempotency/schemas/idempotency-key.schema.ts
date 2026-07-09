import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type IdempotencyKeyDocument = IdempotencyKey & Document;

export enum IdempotencyStatus {
  IN_PROGRESS = 'in-progress',
  COMPLETED = 'completed',
}

export interface IdempotencyResponseSnapshot {
  statusCode: number;
  body: unknown;
}

@Schema({
  collection: 'idempotency_keys',
  timestamps: true,
})
export class IdempotencyKey {
  @Prop({ required: true, trim: true })
  key: string;

  @Prop({ required: true, trim: true })
  route: string;

  @Prop({ trim: true })
  userId?: string;

  @Prop({ required: true, trim: true })
  requestHash: string;

  @Prop({
    required: true,
    enum: Object.values(IdempotencyStatus),
    default: IdempotencyStatus.IN_PROGRESS,
  })
  status: IdempotencyStatus;

  @Prop({ type: Object })
  responseSnapshot?: IdempotencyResponseSnapshot;

  createdAt: Date;
  updatedAt: Date;
}

export const IdempotencyKeySchema =
  SchemaFactory.createForClass(IdempotencyKey);

IdempotencyKeySchema.index({ key: 1, route: 1, userId: 1 }, { unique: true });
// TTL keeps replay records long enough for retries without storing them forever.
IdempotencyKeySchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: 24 * 60 * 60 },
);
