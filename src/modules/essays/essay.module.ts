import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EssayController } from './essay.controller';
import { EssayService } from './services/essay.service';
import { EssayPayloadNormalizerService } from './services/essay-payload-normalizer.service';
import { EssayRepository } from './repositories/essay.repository';
import { Essay, EssaySchema } from './schemas/essay.schema';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Essay.name, schema: EssaySchema }]),
  ],
  controllers: [EssayController],
  providers: [EssayService, EssayRepository, EssayPayloadNormalizerService],
  exports: [EssayService],
})
export class EssayModule {}
