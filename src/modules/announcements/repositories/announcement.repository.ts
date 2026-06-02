import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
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

  async findActiveAnnouncements(): Promise<Announcement[]> {
    const now = new Date();
    return this.announcementModel
      .find({
        status: AnnouncementStatus.ACTIVE,
        $and: [
          { $or: [{ startDate: null }, { startDate: { $lte: now } }] },
          { $or: [{ endDate: null }, { endDate: { $gte: now } }] },
        ],
      })
      .sort({ order: -1 })
      .exec();
  }

  async create(data: Partial<Announcement>): Promise<AnnouncementDocument> {
    const announcement = new this.announcementModel(data);
    return announcement.save();
  }
}
