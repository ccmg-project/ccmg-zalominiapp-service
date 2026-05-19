import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type VideoAdDocument = VideoAd & Document;

export enum VideoAdStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
}

export enum VideoAdPosition {
  HOME = 'HOME',
  COURSE_HUB = 'COURSE_HUB',
  EXAM_HUB = 'EXAM_HUB',
  POPUP = 'POPUP',
}

@Schema({ timestamps: true, collection: 'video_ads' })
export class VideoAd {
  @Prop({ trim: true, required: true })
  title: string;

  @Prop({ trim: true })
  description: string;

  @Prop({ required: true })
  videoUrl: string;

  @Prop()
  linkUrl: string;

  @Prop({ default: VideoAdStatus.INACTIVE, enum: Object.values(VideoAdStatus) })
  status: VideoAdStatus;

  @Prop({ default: 0 })
  order: number;

  @Prop({ default: VideoAdPosition.HOME, enum: Object.values(VideoAdPosition) })
  position: VideoAdPosition;

  @Prop()
  startDate?: Date;

  @Prop()
  endDate?: Date;

  @Prop({ type: Date, default: null })
  autoStartExecutedAt?: Date;

  @Prop({ type: Date, default: null })
  autoEndExecutedAt?: Date;
}

export const VideoAdSchema = SchemaFactory.createForClass(VideoAd);
