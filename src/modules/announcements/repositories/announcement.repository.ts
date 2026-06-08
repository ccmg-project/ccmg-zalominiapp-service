import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Announcement,
  AnnouncementDocument,
  AnnouncementStatus,
} from '../schemas/announcement.schema';

@Injectable()
export class AnnouncementRepository {
  constructor(
    @InjectModel(Announcement.name)
    private readonly announcementModel: Model<AnnouncementDocument>,
  ) {}

  /**
   * Tạo thông báo mới trong database.
   */
  async create(data: Partial<Announcement>): Promise<AnnouncementDocument> {
    const announcement = new this.announcementModel(data);
    return announcement.save();
  }

  /**
   * Lấy thông báo đang hiệu lực cho client.
   */
  async findActiveAnnouncements(): Promise<AnnouncementDocument[]> {
    const now = new Date();
    return this.announcementModel
      .find({
        status: AnnouncementStatus.ACTIVE,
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
      })
      .sort({ order: 1, createdAt: 1 })
      .exec();
  }

  /**
   * Lấy toàn bộ thông báo cho màn quản trị.
   */
  async findAll(): Promise<AnnouncementDocument[]> {
    return this.announcementModel
      .find()
      .sort({ order: 1, createdAt: 1 })
      .exec();
  }

  /**
   * Tìm thông báo theo id.
   */
  async findById(id: string): Promise<AnnouncementDocument | null> {
    return this.announcementModel.findById(id).exec();
  }

  /**
   * Lấy bản ghi có order lớn nhất để tính order mặc định khi tạo mới.
   */
  async findLastOrder(): Promise<Pick<Announcement, 'order'> | null> {
    return this.announcementModel
      .findOne({}, { order: 1 })
      .sort({ order: -1, createdAt: -1 })
      .lean()
      .exec();
  }

  /**
   * Kiểm tra tiêu đề đã tồn tại, hỗ trợ loại trừ bản ghi đang cập nhật.
   */
  async existsTitle(titleRegex: RegExp, excludeId?: string): Promise<boolean> {
    const filter: Record<string, unknown> = { title: { $regex: titleRegex } };
    if (excludeId) filter._id = { $ne: new Types.ObjectId(excludeId) };

    const exists = await this.announcementModel.exists(filter);
    return Boolean(exists);
  }

  /**
   * Cập nhật thông báo và trả về bản ghi sau cập nhật.
   */
  async update(
    id: string,
    data: Partial<Announcement>,
  ): Promise<AnnouncementDocument | null> {
    return this.announcementModel
      .findByIdAndUpdate(id, data, { new: true })
      .exec();
  }

  /**
   * Cập nhật order nhiều thông báo trong một lần ghi.
   */
  async bulkUpdateOrders(
    updates: { id: string; order: number }[],
  ): Promise<number> {
    const operations = updates.map((item) => ({
      updateOne: {
        filter: { _id: new Types.ObjectId(item.id) },
        update: { $set: { order: item.order } },
      },
    }));

    if (operations.length === 0) return 0;
    const result = await this.announcementModel.bulkWrite(operations, {
      ordered: false,
    });
    return Number(result.modifiedCount || 0);
  }

  /**
   * Xóa thông báo theo id.
   */
  async delete(id: string): Promise<AnnouncementDocument | null> {
    return this.announcementModel.findByIdAndDelete(id).exec();
  }

  /**
   * Chuẩn hóa order về dãy 1..N để tránh trùng hoặc hở số.
   */
  async normalizeOrders(): Promise<{ total: number; normalizedCount: number }> {
    const items = await this.announcementModel
      .find({}, '_id order updatedAt createdAt')
      .sort({ order: 1, updatedAt: -1, createdAt: 1, _id: 1 })
      .lean()
      .exec();

    const operations = items.flatMap((item, index) => {
      const desiredOrder = index + 1;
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
      await this.announcementModel.bulkWrite(operations, { ordered: true });
    }

    return { total: items.length, normalizedCount: operations.length };
  }
}
