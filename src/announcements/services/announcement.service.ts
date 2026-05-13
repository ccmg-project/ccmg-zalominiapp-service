import { Injectable } from '@nestjs/common';
import { AnnouncementRepository } from '../repositories/announcement.repository';
import { Announcement, AnnouncementDocument } from '../schemas/announcement.schema';
import { CreateAnnouncementRequestDto } from '../dto/request/create-announcement.request.dto';

@Injectable()
export class AnnouncementService {
  constructor(private readonly announcementRepository: AnnouncementRepository) {}

  async getActiveAnnouncements(): Promise<Announcement[]> {
    return this.announcementRepository.findActiveAnnouncements();
  }

  async create(dto: CreateAnnouncementRequestDto): Promise<AnnouncementDocument> {
    return this.announcementRepository.create(dto);
  }
}
