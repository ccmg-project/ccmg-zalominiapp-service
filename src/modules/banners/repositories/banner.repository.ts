import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Banner, BannerDocument } from '../schemas/banner.schema';
import { QueryBannerRequestDto } from '../dto/query-banner.request.dto';
import { BannerPosition } from '../dto/create-banner.request.dto';

@Injectable()
export class BannerRepository {
  constructor(
    @InjectModel(Banner.name)
    private readonly bannerModel: Model<BannerDocument>,
  ) {}

  // Tạo một banner mới trong database
  async create(data: Partial<Banner>): Promise<BannerDocument> {
    const banner = new this.bannerModel(data);
    return banner.save();
  }

  // Lấy tất cả banner đang active, lọc theo position và thời gian hiển thị
  async findAllActive(position?: BannerPosition): Promise<BannerDocument[]> {
    const now = new Date();
    const filter: Record<string, any> = {
      status: 'active',
      $and: [
        { $or: [{ startDate: null }, { startDate: { $lte: now } }] },
        { $or: [{ endDate: null }, { endDate: { $gte: now } }] },
      ],
    };

    if (position) {
      filter.position = position;
    }

    return this.bannerModel
      .find(filter)
      .sort({ order: -1, createdAt: -1 })
      .exec();
  }

  // Lấy tất cả banner (bao gồm inactive) - dùng cho Admin
  async findAll(query?: QueryBannerRequestDto): Promise<BannerDocument[]> {
    const filter: Record<string, any> = {};

    if (query?.position) filter.position = query.position;
    if (query?.status) filter.status = query.status;

    return this.bannerModel
      .find(filter)
      .sort({ order: -1, createdAt: -1 })
      .exec();
  }

  // Tìm banner theo ID
  async findById(id: string): Promise<BannerDocument | null> {
    return this.bannerModel.findById(id).exec();
  }

  // Cập nhật thông tin banner theo ID
  async update(
    id: string,
    data: Partial<Banner>,
  ): Promise<BannerDocument | null> {
    return this.bannerModel
      .findByIdAndUpdate(id, data, { new: true })
      .exec();
  }

  // Xóa banner theo ID
  async delete(id: string): Promise<BannerDocument | null> {
    return this.bannerModel.findByIdAndDelete(id).exec();
  }
}
