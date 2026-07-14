import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Announcement,
  AnnouncementSchema,
} from '../../modules/announcements/schemas/announcement.schema';
import {
  Banner,
  BannerSchema,
} from '../../modules/banners/schemas/banner.schema';
import {
  VideoAd,
  VideoAdSchema,
} from '../../modules/video-ads/schemas/video-ad.schema';
import { ScheduledStatusSyncService } from './scheduled-status-sync.service';

@Module({
  imports: [
    ConfigModule,
    MongooseModule.forFeature([
      { name: Announcement.name, schema: AnnouncementSchema },
      { name: Banner.name, schema: BannerSchema },
      { name: VideoAd.name, schema: VideoAdSchema },
    ]),
  ],
  providers: [ScheduledStatusSyncService],
})
export class CommonJobsModule {}
