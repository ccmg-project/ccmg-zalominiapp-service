import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type ProcessedEventDocument = ProcessedEvent & Document;

@Schema({
  collection: 'processed_events',
  timestamps: true,
})
export class ProcessedEvent {
  @Prop({ required: true, trim: true })
  handler: string;

  @Prop({ required: true, trim: true })
  eventId: string;

  @Prop({ required: true, default: Date.now })
  processedAt: Date;
}

export const ProcessedEventSchema =
  SchemaFactory.createForClass(ProcessedEvent);

ProcessedEventSchema.index({ handler: 1, eventId: 1 }, { unique: true });
