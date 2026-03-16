import { Controller, Get } from '@nestjs/common';
import { AnnouncementsService } from './services/announcements.service';

@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly announcementsService: AnnouncementsService) {}

  @Get('active')
  async getActive() {
    return this.announcementsService.getActiveAnnouncements();
  }
}
