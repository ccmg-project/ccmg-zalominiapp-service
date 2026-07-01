import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { RankingAdminController } from './controllers/ranking-admin.controller';
import { RankingController } from './controllers/ranking.controller';
import { PointTransactionRepository } from './repositories/point-transaction.repository';
import { RankingConfigRepository } from './repositories/ranking-config.repository';
import { UserRankingProfileRepository } from './repositories/user-ranking-profile.repository';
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
import { LeaderboardService } from './services/leaderboard.service';
import { RankingConfigService } from './services/ranking-config.service';
import { RankingService } from './services/ranking.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: RankingConfig.name, schema: RankingConfigSchema },
      { name: UserRankingProfile.name, schema: UserRankingProfileSchema },
      { name: PointTransaction.name, schema: PointTransactionSchema },
    ]),
  ],
  controllers: [RankingController, RankingAdminController],
  providers: [
    RankingService,
    RankingConfigService,
    LeaderboardService,
    RankingConfigRepository,
    UserRankingProfileRepository,
    PointTransactionRepository,
  ],
  exports: [RankingService, RankingConfigService, LeaderboardService],
})
export class RankingModule {}
