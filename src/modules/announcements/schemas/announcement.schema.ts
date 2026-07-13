import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { AnnouncementStatus } from '../interfaces/announcement.enums';

export type AnnouncementDocument = Announcement & Document;
export { AnnouncementStatus } from '../interfaces/announcement.enums';

@Schema({ timestamps: true, collection: 'announcements' })
export class Announcement {
  @Prop({ trim: true, required: true })
  title: string;

  @Prop({ trim: true, default: '' })
  targetUrl: string;

  @Prop({ trim: true, default: 'info' })
  type: string;

  @Prop({
    type: String,
    enum: Object.values(AnnouncementStatus),
    default: AnnouncementStatus.ACTIVE,
  })
  status: AnnouncementStatus;

  @Prop({ default: 0, min: 0 })
  order: number;

  @Prop({ type: Date, default: Date.now })
  startDate: Date | null;

  @Prop({ type: Date, default: null })
  endDate?: Date | null;

  @Prop({ type: Date, default: null })
  autoStartExecutedAt?: Date | null;

  @Prop({ type: Date, default: null })
  autoEndExecutedAt?: Date | null;
}

export const AnnouncementSchema = SchemaFactory.createForClass(Announcement);

// Virtual id giúp response thống nhất với admin BE cũ mà không đổi _id trong MongoDB.
AnnouncementSchema.virtual('id').get(function (this: AnnouncementDocument) {
  return this._id?.toString();
});

// effectiveStatus phản ánh trạng thái hiển thị thực tế theo status và khoảng thời gian hiệu lực.
AnnouncementSchema.virtual('effectiveStatus').get(function (
  this: Announcement,
) {
  if (this.status !== AnnouncementStatus.ACTIVE) return false;

  const now = new Date();
  if (this.startDate && now < this.startDate) return false;
  if (this.endDate && now > this.endDate) return false;

  return true;
});

// Bật virtual trong JSON/object để FE nhận được id/effectiveStatus.
AnnouncementSchema.set('toJSON', { virtuals: true });
AnnouncementSchema.set('toObject', { virtuals: true });

// Index phục vụ lọc active và kiểm tra trùng tiêu đề nhanh hơn.
AnnouncementSchema.index({ status: 1, startDate: 1, endDate: 1 });
AnnouncementSchema.index({ title: 1 });
