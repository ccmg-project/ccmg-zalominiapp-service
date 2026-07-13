import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Banner, BannerSchema } from './schemas/banner.schema';
import { BannerRepository } from './repositories/banner.repository';
import { BannerService } from './services/banner.service';
import { BannerController } from './banners.controller';
import { ApprovalModule } from 'src/modules/approval/public-api';

@Module({
  imports: [
    forwardRef(() => ApprovalModule),
    MongooseModule.forFeature([{ name: Banner.name, schema: BannerSchema }]),
  ],
  controllers: [BannerController],
  providers: [BannerService, BannerRepository],
  exports: [BannerService],
})
export class BannersModule {}
