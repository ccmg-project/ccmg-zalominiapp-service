import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Flashcard, FlashcardSchema } from './schemas/flashcard.schema';
import {
  UserFlashcardData,
  UserFlashcardDataSchema,
} from './schemas/user-flashcard-data.schema';
import { FlashcardRepository } from './repositories/flashcard.repository';
import { UserFlashcardDataRepository } from './repositories/user-flashcard-data.repository';
import { FlashcardService } from './services/flashcard.service';
import { FlashcardController } from './flashcard.controller';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Flashcard.name, schema: FlashcardSchema },
      { name: UserFlashcardData.name, schema: UserFlashcardDataSchema },
    ]),
    AuthModule,
  ],
  controllers: [FlashcardController],
  providers: [
    FlashcardService,
    FlashcardRepository,
    UserFlashcardDataRepository,
  ],
  exports: [FlashcardRepository],
})
export class FlashcardModule {}
