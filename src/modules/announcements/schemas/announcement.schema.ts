import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type AnnouncementDocument = Announcement & Document;

export enum AnnouncementStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
}

@Schema({ timestamps: true })
export class Announcement {
  @Prop({ required: true })
  title: string;

  @Prop()
  targetUrl: string;

  @Prop({ required: true })
  type: string;

  @Prop({ enum: AnnouncementStatus, default: AnnouncementStatus.ACTIVE })
  status: AnnouncementStatus;

  @Prop({ required: true, default: 0 })
  order: number;

  @Prop()
  startDate: Date;

  @Prop()
  endDate: Date;

  @Prop()
  autoStartExecutedAt: Date;

  @Prop()
  autoEndExecutedAt: Date;
}

export const AnnouncementSchema = SchemaFactory.createForClass(Announcement);
