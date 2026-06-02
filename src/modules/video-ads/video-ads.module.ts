import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { VideoAdsController } from './video-ads.controller';
import { VideoAdsService } from './services/video-ads.service';
import { VideoAdRepository } from './repositories/video-ad.repository';
import { VideoAd, VideoAdSchema } from './schemas/video-ad.schema';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: VideoAd.name, schema: VideoAdSchema }]),
  ],
  controllers: [VideoAdsController],
  providers: [VideoAdsService, VideoAdRepository],
  exports: [VideoAdsService],
})
export class VideoAdsModule {}
