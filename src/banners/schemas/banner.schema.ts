import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type BannerDocument = Banner & Document;

@Schema({ timestamps: true })
export class Banner {
  @Prop({ trim: true })
  title: string;

  @Prop({ required: true })
  imageUrl: string; // Lưu CDN/S3 URL

  @Prop({ default: 'active', enum: ['active', 'inactive'] })
  status: string;

  @Prop({ default: 0 })
  order: number; // Độ ưu tiên hiển thị (số lớn = ưu tiên hơn)

  // Phân loại banner cho từng page (option cho tương lai)
  @Prop({ default: 'HOME', enum: ['HOME', 'COURSE_HUB', 'EXAM_HUB', 'POPUP'] })
  position: string;


  @Prop()
  startDate?: Date; // Ngày bắt đầu hiển thị (tùy chọn)

  @Prop()
  endDate?: Date; // Ngày kết thúc hiển thị (tùy chọn)

  @Prop({ type: Date, default: null })
  autoStartExecutedAt?: Date; // Đánh dấu đã xử lý tự động bật theo mốc startDate để tránh lặp

  @Prop({ type: Date, default: null })
  autoEndExecutedAt?: Date; // Đánh dấu đã xử lý tự động tắt theo mốc endDate để tránh lặp
}

export const BannerSchema = SchemaFactory.createForClass(Banner);
