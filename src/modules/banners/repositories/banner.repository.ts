import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Banner,
  BannerDocument,
  BannerPosition,
  BannerStatus,
} from '../schemas/banner.schema';
import { QueryBannerRequestDto } from '../dto/query-banner.request.dto';

@Injectable()
export class BannerRepository {
  constructor(
    @InjectModel(Banner.name)
    private readonly bannerModel: Model<BannerDocument>,
  ) {}

  /**
   * Tạo banner mới trong database.
   */
  async create(data: Partial<Banner>): Promise<BannerDocument> {
    const banner = new this.bannerModel(data);
    return banner.save();
  }

  /**
   * Lấy banner đang hiển thị thực tế theo status và khoảng thời gian hiệu lực.
   */
  async findAllActive(position?: BannerPosition): Promise<BannerDocument[]> {
    const now = new Date();
    const filter: Record<string, any> = {
      status: BannerStatus.ACTIVE,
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

    return this.bannerModel
      .find(filter)
      .sort({ order: -1, createdAt: -1 })
      .exec();
  }

  /**
   * Lấy danh sách banner cho màn quản trị, có hỗ trợ lọc theo position/status.
   */
  async findAll(query?: QueryBannerRequestDto): Promise<BannerDocument[]> {
    const filter: Record<string, any> = {};

    if (query?.position) filter.position = query.position;
    if (query?.status) filter.status = query.status;

    return this.bannerModel
      .find(filter)
      .sort({ order: -1, createdAt: -1 })
      .exec();
  }

  /**
   * Lấy banner theo ObjectId.
   */
  async findById(id: string): Promise<BannerDocument | null> {
    return this.bannerModel.findById(id).exec();
  }

  /**
   * Lấy bản ghi có order lớn nhất để tính order mặc định khi tạo mới.
   */
  async findLastOrder(): Promise<Pick<Banner, 'order'> | null> {
    return this.bannerModel
      .findOne({}, { order: 1 })
      .sort({ order: -1, createdAt: -1 })
      .lean()
      .exec();
  }

  /**
   * Kiểm tra trùng tiêu đề bằng regex đã chuẩn hóa, có thể loại trừ bản ghi hiện tại khi update.
   */
  async existsTitle(titleRegex: RegExp, excludeId?: string): Promise<boolean> {
    const query: Record<string, any> = { title: { $regex: titleRegex } };
    if (excludeId) {
      query._id = { $ne: new Types.ObjectId(excludeId) };
    }

    const count = await this.bannerModel.countDocuments(query).exec();
    return count > 0;
  }

  /**
   * Cập nhật banner theo id và trả về bản ghi mới nhất.
   */
  async update(
    id: string,
    data: Partial<Banner>,
  ): Promise<BannerDocument | null> {
    return this.bannerModel
      .findByIdAndUpdate(id, data, { new: true })
      .exec();
  }

  /**
   * Xóa banner theo id và trả về bản ghi vừa xóa để service cleanup file liên quan.
   */
  async delete(id: string): Promise<BannerDocument | null> {
    return this.bannerModel.findByIdAndDelete(id).exec();
  }

  /**
   * Chuẩn hóa order về dãy 1..N theo quy tắc số lớn hiển thị trước.
   */
  async normalizeOrders(): Promise<{ total: number; normalizedCount: number }> {
    const items = await this.bannerModel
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
      await this.bannerModel.bulkWrite(operations, { ordered: true });
    }

    return { total, normalizedCount: operations.length };
  }
}
