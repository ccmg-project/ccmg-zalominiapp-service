import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Flashcard, FlashcardSchema } from './schemas/flashcard.schema';
import {
  FlashcardSet,
  FlashcardSetSchema,
} from './schemas/flashcard-set.schema';
import {
  UserFlashcardData,
  UserFlashcardDataSchema,
} from './schemas/user-flashcard-data.schema';
import { FlashcardRepository } from './repositories/flashcard.repository';
import { FlashcardSetRepository } from './repositories/flashcard-set.repository';
import { UserFlashcardDataRepository } from './repositories/user-flashcard-data.repository';
import { FlashcardService } from './services/flashcard.service';
import { FlashcardController } from './flashcard.controller';
// import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Flashcard.name, schema: FlashcardSchema },
      { name: FlashcardSet.name, schema: FlashcardSetSchema },
      { name: UserFlashcardData.name, schema: UserFlashcardDataSchema },
    ]),
    // AuthModule,
  ],
  controllers: [FlashcardController],
  providers: [
    FlashcardService,
    FlashcardRepository,
    FlashcardSetRepository,
    UserFlashcardDataRepository,
  ],
  exports: [FlashcardRepository, FlashcardSetRepository],
})
export class FlashcardModule {}
