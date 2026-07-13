import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { VideoAdPosition, VideoAdStatus } from '../interfaces/video-ad.enums';

export type VideoAdDocument = VideoAd & Document;
export { VideoAdPosition, VideoAdStatus } from '../interfaces/video-ad.enums';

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

  @Prop({
    type: String,
    default: VideoAdStatus.INACTIVE,
    enum: Object.values(VideoAdStatus),
  })
  status: VideoAdStatus;

  @Prop({ default: 0 })
  order: number;

  @Prop({
    type: String,
    default: VideoAdPosition.HOME,
    enum: Object.values(VideoAdPosition),
  })
  position: VideoAdPosition;

  @Prop({ type: Date, default: Date.now })
  startDate?: Date | null;

  @Prop({ type: Date, default: null })
  endDate?: Date | null;

  @Prop({ type: Date, default: null })
  autoStartExecutedAt?: Date | null;

  @Prop({ type: Date, default: null })
  autoEndExecutedAt?: Date | null;
}

export const VideoAdSchema = SchemaFactory.createForClass(VideoAd);

// Virtual id giúp response thống nhất với dữ liệu admin BE cũ mà không đổi _id trong MongoDB.
VideoAdSchema.virtual('id').get(function (this: VideoAdDocument) {
  return this._id?.toString();
});

// effectiveStatus phản ánh trạng thái hiển thị thực tế theo status và khoảng thời gian hiệu lực.
VideoAdSchema.virtual('effectiveStatus').get(function (this: VideoAd) {
  if (this.status !== VideoAdStatus.ACTIVE) return false;

  const now = new Date();
  if (this.startDate && now < this.startDate) return false;
  if (this.endDate && now > this.endDate) return false;

  return true;
});

// Bật virtual trong JSON/object để Swagger và FE nhận được id/effectiveStatus.
VideoAdSchema.set('toJSON', { virtuals: true });
VideoAdSchema.set('toObject', { virtuals: true });

// Index phục vụ lọc danh sách active và kiểm tra trùng tiêu đề ổn định hơn.
VideoAdSchema.index({ status: 1, position: 1, startDate: 1, endDate: 1 });
VideoAdSchema.index({ title: 1 });
