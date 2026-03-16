import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type AnnouncementDocument = Announcement & Document;

@Schema({ timestamps: true })
export class Announcement {
  @Prop({ required: true })
  title: string;

  @Prop()
  targetUrl: string;

  @Prop({ required: true })
  type: string;

  @Prop({ default: true })
  isActive: boolean;

  @Prop({ required: true, default: 0 })
  priority: number;

  @Prop()
  startDate: Date;

  @Prop()
  endDate: Date;
}

export const AnnouncementSchema = SchemaFactory.createForClass(Announcement);
