import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AnnouncementService } from './services/announcement.service';
import { AnnouncementController } from './announcement.controller';
import {
  Announcement,
  AnnouncementSchema,
} from './schemas/announcement.schema';
import { AnnouncementRepository } from './repositories/announcement.repository';
import { ApprovalModule } from 'src/modules/approval/public-api';

@Module({
  imports: [
    forwardRef(() => ApprovalModule),
    MongooseModule.forFeature([
      { name: Announcement.name, schema: AnnouncementSchema },
    ]),
  ],
  controllers: [AnnouncementController],
  providers: [AnnouncementService, AnnouncementRepository],
  exports: [AnnouncementService, AnnouncementRepository],
})
export class AnnouncementModule {}
