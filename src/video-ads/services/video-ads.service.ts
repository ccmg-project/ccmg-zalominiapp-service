import { Injectable, NotFoundException } from '@nestjs/common';
import { VideoAdRepository } from '../repositories/video-ad.repository';
import { CreateVideoAdRequestDto } from '../dto/create-video-ad.request.dto';
import { UpdateVideoAdRequestDto } from '../dto/update-video-ad.request.dto';
import { QueryVideoAdRequestDto } from '../dto/query-video-ad.request.dto';
import { VideoAdPosition, VideoAdDocument } from '../schemas/video-ad.schema';

@Injectable()
export class VideoAdsService {
  constructor(private readonly videoAdRepository: VideoAdRepository) {}

  async create(dto: CreateVideoAdRequestDto): Promise<VideoAdDocument> {
    const { startDate, endDate, autoStartExecutedAt, autoEndExecutedAt, ...rest } = dto;
    const data: any = { ...rest };
    if (startDate) data.startDate = new Date(startDate);
    if (endDate) data.endDate = new Date(endDate);
    if (autoStartExecutedAt) data.autoStartExecutedAt = new Date(autoStartExecutedAt);
    if (autoEndExecutedAt) data.autoEndExecutedAt = new Date(autoEndExecutedAt);
    
    return this.videoAdRepository.create(data);
  }

  async findAll(query: QueryVideoAdRequestDto): Promise<VideoAdDocument[]> {
    return this.videoAdRepository.findAll(query);
  }

  async getActive(position?: VideoAdPosition): Promise<VideoAdDocument[]> {
    return this.videoAdRepository.findActive(position);
  }

  async findOne(id: string): Promise<VideoAdDocument> {
    const videoAd = await this.videoAdRepository.findById(id);
    if (!videoAd) {
      throw new NotFoundException(`Video ad with ID ${id} not found`);
    }
    return videoAd;
  }

  async update(id: string, dto: UpdateVideoAdRequestDto): Promise<VideoAdDocument> {
    const { startDate, endDate, autoStartExecutedAt, autoEndExecutedAt, ...rest } = dto;
    const data: any = { ...rest };
    if (startDate) data.startDate = new Date(startDate);
    if (endDate) data.endDate = new Date(endDate);
    if (autoStartExecutedAt) data.autoStartExecutedAt = new Date(autoStartExecutedAt);
    if (autoEndExecutedAt) data.autoEndExecutedAt = new Date(autoEndExecutedAt);

    const videoAd = await this.videoAdRepository.update(id, data);
    if (!videoAd) {
      throw new NotFoundException(`Video ad with ID ${id} not found`);
    }
    return videoAd;
  }

  async remove(id: string): Promise<VideoAdDocument> {
    const videoAd = await this.videoAdRepository.delete(id);
    if (!videoAd) {
      throw new NotFoundException(`Video ad with ID ${id} not found`);
    }
    return videoAd;
  }
}
