import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type PointTransactionDocument = PointTransaction & Document;

@Schema({
  timestamps: true,
  collection: 'point_transactions',
})
export class PointTransaction {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  eventType: string;

  @Prop({ required: true, trim: true })
  sourceId: string;

  @Prop({ required: true, trim: true, unique: true })
  idempotencyKey: string;

  @Prop({ required: true, min: 0 })
  requestedPoints: number;

  @Prop({ required: true, min: 0 })
  awardedPoints: number;

  @Prop({ required: true, default: false })
  dailyCapApplied: boolean;

  @Prop({ type: Object, default: {} })
  metadata: Record<string, unknown>;

  createdAt: Date;
  updatedAt: Date;
}

export const PointTransactionSchema =
  SchemaFactory.createForClass(PointTransaction);

PointTransactionSchema.index({ userId: 1, createdAt: -1 });
PointTransactionSchema.index({ eventType: 1, sourceId: 1 });
