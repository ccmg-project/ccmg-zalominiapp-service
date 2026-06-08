import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  VideoAd,
  VideoAdDocument,
  VideoAdPosition,
  VideoAdStatus,
} from '../schemas/video-ad.schema';
import { QueryVideoAdRequestDto } from '../dto/query-video-ad.request.dto';

@Injectable()
export class VideoAdRepository {
  constructor(
    @InjectModel(VideoAd.name)
    private readonly videoAdModel: Model<VideoAdDocument>,
  ) {}

  /**
   * Tạo video quảng cáo mới trong collection video_ads.
   */
  async create(data: Partial<VideoAd>): Promise<VideoAdDocument> {
    const videoAd = new this.videoAdModel(data);
    return videoAd.save();
  }

  /**
   * Lấy danh sách quản trị theo bộ lọc, sắp xếp giống admin BE cũ.
   */
  async findAll(query: QueryVideoAdRequestDto): Promise<VideoAdDocument[]> {
    const filter: Record<string, unknown> = {};

    if (query.position) filter.position = query.position;
    if (query.status) filter.status = query.status;
    if (query.search) {
      filter.title = { $regex: query.search, $options: 'i' };
    }

    return this.videoAdModel
      .find(filter)
      .sort({ order: -1, createdAt: -1 })
      .exec();
  }

  /**
   * Lấy video quảng cáo đang hiệu lực cho client, không phụ thuộc query status.
   */
  async findActive(position?: VideoAdPosition): Promise<VideoAdDocument[]> {
    const now = new Date();
    const filter: Record<string, unknown> = {
      status: VideoAdStatus.ACTIVE,
      $and: [
        {
          $or: [
            { startDate: { $exists: false } },
            { startDate: null },
            { startDate: { $lte: now } },
          ],
        },
        {
          $or: [
            { endDate: { $exists: false } },
            { endDate: null },
            { endDate: { $gte: now } },
          ],
        },
      ],
    };

    if (position) filter.position = position;

    return this.videoAdModel
      .find(filter)
      .sort({ order: -1, createdAt: -1 })
      .exec();
  }

  /**
   * Tìm một video quảng cáo theo ObjectId.
   */
  async findById(id: string): Promise<VideoAdDocument | null> {
    return this.videoAdModel.findById(id).exec();
  }

  /**
   * Lấy bản ghi có order lớn nhất để tính thứ tự mặc định khi tạo mới.
   */
  async findLastOrder(): Promise<Pick<VideoAd, 'order'> | null> {
    return this.videoAdModel
      .findOne({}, { order: 1 })
      .sort({ order: -1, createdAt: -1 })
      .lean()
      .exec();
  }

  /**
   * Kiểm tra tiêu đề đã tồn tại, hỗ trợ loại trừ bản ghi đang cập nhật.
   */
  async existsTitle(
    titleRegex: RegExp,
    excludeId?: string,
  ): Promise<boolean> {
    const filter: Record<string, unknown> = { title: { $regex: titleRegex } };
    if (excludeId) filter._id = { $ne: new Types.ObjectId(excludeId) };

    const exists = await this.videoAdModel.exists(filter);
    return Boolean(exists);
  }

  /**
   * Cập nhật video quảng cáo và trả về bản ghi sau cập nhật.
   */
  async update(
    id: string,
    data: Partial<VideoAd>,
  ): Promise<VideoAdDocument | null> {
    return this.videoAdModel
      .findByIdAndUpdate(id, data, { new: true })
      .exec();
  }

  /**
   * Xóa video quảng cáo theo id.
   */
  async delete(id: string): Promise<VideoAdDocument | null> {
    return this.videoAdModel.findByIdAndDelete(id).exec();
  }

  /**
   * Chuẩn hóa order về dãy 1..N để tránh trùng hoặc hở số sau khi xóa.
   */
  async normalizeOrders(): Promise<{ total: number; normalizedCount: number }> {
    const items = await this.videoAdModel
      .find({}, '_id order createdAt')
      .sort({ order: -1, createdAt: -1, _id: 1 })
      .lean()
      .exec();

    const total = items.length;
    const operations = items.flatMap((item, index) => {
      const desiredOrder = total - index;
      return Number(item.order) === desiredOrder
        ? []
        : [
            {
              updateOne: {
                filter: { _id: item._id },
                update: { $set: { order: desiredOrder } },
              },
            },
          ];
    });

    if (operations.length > 0) {
      await this.videoAdModel.bulkWrite(operations, { ordered: true });
    }

    return { total, normalizedCount: operations.length };
  }
}
