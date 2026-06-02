import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  VideoAd,
  VideoAdDocument,
  VideoAdStatus,
  VideoAdPosition,
} from '../schemas/video-ad.schema';
import { QueryVideoAdRequestDto } from '../dto/query-video-ad.request.dto';

@Injectable()
export class VideoAdRepository {
  constructor(
    @InjectModel(VideoAd.name)
    private readonly videoAdModel: Model<VideoAdDocument>,
  ) {}

  async create(data: any): Promise<VideoAdDocument> {
    const videoAd = new this.videoAdModel(data);
    return videoAd.save();
  }

  async findAll(query: QueryVideoAdRequestDto): Promise<VideoAdDocument[]> {
    const filter: any = {};
    if (query.position) {
      filter.position = query.position;
    }
    if (query.status) {
      filter.status = query.status;
    }
    if (query.search) {
      filter.title = { $regex: query.search, $options: 'i' };
    }
    return this.videoAdModel.find(filter).sort({ order: -1, createdAt: -1 }).exec();
  }

  async findActive(position?: VideoAdPosition): Promise<VideoAdDocument[]> {
    const now = new Date();
    const filter: any = {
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
    if (position) {
      filter.position = position;
    }
    return this.videoAdModel.find(filter).sort({ order: -1, createdAt: -1 }).exec();
  }

  async findById(id: string): Promise<VideoAdDocument | null> {
    return this.videoAdModel.findById(id).exec();
  }

  async update(id: string, data: any): Promise<VideoAdDocument | null> {
    return this.videoAdModel
      .findByIdAndUpdate(id, data, { new: true })
      .exec();
  }

  async delete(id: string): Promise<VideoAdDocument | null> {
    return this.videoAdModel.findByIdAndDelete(id).exec();
  }
}
