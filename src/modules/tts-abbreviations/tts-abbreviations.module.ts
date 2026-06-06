import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  TtsAbbreviation,
  TtsAbbreviationSchema,
} from './schemas/tts-abbreviation.schema';
import { TtsAbbreviationRepository } from './repositories/tts-abbreviation.repository';
import { TtsAbbreviationService } from './services/tts-abbreviation.service';
import { TtsAbbreviationsController } from './tts-abbreviations.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: TtsAbbreviation.name, schema: TtsAbbreviationSchema },
    ]),
  ],
  controllers: [TtsAbbreviationsController],
  providers: [TtsAbbreviationRepository, TtsAbbreviationService],
  exports: [TtsAbbreviationService],
})
export class TtsAbbreviationsModule {}
