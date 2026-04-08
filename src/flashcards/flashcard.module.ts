import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Flashcard, FlashcardSchema } from './schemas/flashcard.schema';
import {
  UserCardProgress,
  UserCardProgressSchema,
} from './schemas/user-card-progress.schema';
import {
  UserSavedSet,
  UserSavedSetSchema,
} from './schemas/user-saved-set.schema';
import { FlashcardRepository } from './repositories/flashcard.repository';
import { UserCardProgressRepository } from './repositories/user-card-progress.repository';
import { UserSavedSetRepository } from './repositories/user-saved-set.repository';
import { FlashcardService } from './services/flashcard.service';
import { FlashcardController } from './flashcard.controller';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Flashcard.name, schema: FlashcardSchema },
      { name: UserCardProgress.name, schema: UserCardProgressSchema },
      { name: UserSavedSet.name, schema: UserSavedSetSchema },
    ]),
    AuthModule,
  ],
  controllers: [FlashcardController],
  providers: [
    FlashcardService,
    FlashcardRepository,
    UserCardProgressRepository,
    UserSavedSetRepository,
  ],
  exports: [FlashcardRepository],
})
export class FlashcardModule {}
