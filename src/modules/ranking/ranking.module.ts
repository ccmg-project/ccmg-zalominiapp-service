import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { RankingAdminController } from './controller/ranking-admin.controller';
import { RankingController } from './controller/ranking.controller';
import { PointTransactionRepository } from './repositories/point-transaction.repository';
import { RankingConfigRepository } from './repositories/ranking-config.repository';
import { UserRankingProfileRepository } from './repositories/user-ranking-profile.repository';
import { UserLearningStreakRepository } from './repositories/user-learning-streak.repository';
import {
  PointTransaction,
  PointTransactionSchema,
} from './schemas/point-transaction.schema';
import {
  RankingConfig,
  RankingConfigSchema,
} from './schemas/ranking-config.schema';
import {
  UserRankingProfile,
  UserRankingProfileSchema,
} from './schemas/user-ranking-profile.schema';
import {
  UserLearningStreak,
  UserLearningStreakSchema,
} from './schemas/user-learning-streak.schema';
import { LeaderboardService } from './services/leaderboard.service';
import { LearningStreakService } from './services/learning-streak.service';
import { RankingConfigService } from './services/ranking-config.service';
import { RankingService } from './services/ranking.service';
import { OnExamCompletedHandler } from './events/on-exam-completed.handler';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: RankingConfig.name, schema: RankingConfigSchema },
      { name: UserRankingProfile.name, schema: UserRankingProfileSchema },
      { name: PointTransaction.name, schema: PointTransactionSchema },
      { name: UserLearningStreak.name, schema: UserLearningStreakSchema },
    ]),
  ],
  controllers: [RankingController, RankingAdminController],
  providers: [
    RankingService,
    RankingConfigService,
    LeaderboardService,
    LearningStreakService,
    RankingConfigRepository,
    UserRankingProfileRepository,
    PointTransactionRepository,
    UserLearningStreakRepository,
    OnExamCompletedHandler,
  ],
  exports: [
    RankingService,
    RankingConfigService,
    LeaderboardService,
    LearningStreakService,
  ],
})
export class RankingModule {}
