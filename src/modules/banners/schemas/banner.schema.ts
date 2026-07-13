import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import {
  BannerPosition,
  BannerStatus,
} from '../interfaces/banner.enums';

export type BannerDocument = Banner & Document;
export { BannerPosition, BannerStatus } from '../interfaces/banner.enums';

@Schema({ timestamps: true, collection: 'banners' })
export class Banner {
  @Prop({ trim: true, required: true })
  title: string;

  @Prop({ trim: true, required: true })
  description: string;

  @Prop({ trim: true, required: true })
  linkUrl: string;

  @Prop({ required: true })
  imageUrl: string;

  @Prop({
    type: String,
    default: BannerStatus.ACTIVE,
    enum: Object.values(BannerStatus),
  })
  status: BannerStatus;

  @Prop({ default: 0, min: 0 })
  order: number;

  @Prop({
    type: String,
    default: BannerPosition.HOME,
    enum: Object.values(BannerPosition),
  })
  position: BannerPosition;

  @Prop({ type: Date, default: Date.now })
  startDate?: Date | null;

  @Prop({ type: Date, default: null })
  endDate?: Date | null;

  @Prop({ type: Date, default: null })
  autoStartExecutedAt?: Date | null;

  @Prop({ type: Date, default: null })
  autoEndExecutedAt?: Date | null;
}

export const BannerSchema = SchemaFactory.createForClass(Banner);

// Virtual id giúp response thống nhất với admin BE cũ mà không đổi _id trong MongoDB.
BannerSchema.virtual('id').get(function (this: BannerDocument) {
  return this._id?.toString();
});

// effectiveStatus phản ánh trạng thái hiển thị thực tế theo status và khoảng thời gian hiệu lực.
BannerSchema.virtual('effectiveStatus').get(function (this: Banner) {
  if (this.status !== BannerStatus.ACTIVE) return false;

  const now = new Date();
  if (this.startDate && now < this.startDate) return false;
  if (this.endDate && now > this.endDate) return false;

  return true;
});

// Bật virtual trong JSON/object để Swagger và FE nhận được id/effectiveStatus.
BannerSchema.set('toJSON', { virtuals: true });
BannerSchema.set('toObject', { virtuals: true });

// Index phục vụ lọc banner active và kiểm tra trùng tiêu đề ổn định hơn.
BannerSchema.index({ status: 1, position: 1, startDate: 1, endDate: 1 });
BannerSchema.index({ title: 1 });
