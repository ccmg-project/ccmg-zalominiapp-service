import { Module } from '@nestjs/common';
import { EssayController } from './essay.controller';
import { EssayService } from './services/essay.service';
import { EssayPayloadNormalizerService } from './services/essay-payload-normalizer.service';
import { EssayRepositoryModule } from './essay-repository.module';

@Module({
  imports: [EssayRepositoryModule],
  controllers: [EssayController],
  providers: [EssayService, EssayPayloadNormalizerService],
  exports: [EssayService],
})
export class EssayModule {}
