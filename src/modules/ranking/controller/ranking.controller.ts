import { Controller, Get, HttpStatus, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiResponse } from 'src/common/response/api-response';
import { CurrentUser } from 'src/modules/auth/decorators/current-user.decorator';
import { Permissions } from 'src/modules/permissions/decorators/permission.decorator';
import { RankingTransactionQueryDto } from '../dto/ranking-query.dto';
import { LeaderboardService } from '../services/leaderboard.service';
import { LearningStreakService } from '../services/learning-streak.service';
import { RankingService } from '../services/ranking.service';

@ApiTags('Ranking')
@ApiBearerAuth()
@Controller('v1/ranking')
export class RankingController {
  constructor(
    private readonly rankingService: RankingService,
    private readonly leaderboardService: LeaderboardService,
    private readonly learningStreakService: LearningStreakService,
  ) {}

  @Get('me')
  @Permissions('read:ranking')
  @ApiOperation({ summary: 'Get current user ranking profile' })
  async getMe(@Req() req: Request, @CurrentUser('id') userId: string) {
    await this.rankingService.getOrCreateUserProfile(userId);
    const data = await this.leaderboardService.getProfileOverview(userId);
    return ApiResponse.success(data, 'OK', HttpStatus.OK, req.url);
  }

  @Get('me/learning-streak')
  @Permissions('read:ranking')
  @ApiOperation({ summary: 'Get current user learning streak' })
  async getMyLearningStreak(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
  ) {
    const data = await this.learningStreakService.getOverview(userId);
    return ApiResponse.success(data, 'OK', HttpStatus.OK, req.url);
  }

  @Get('leaderboard')
  @Permissions('read:ranking')
  @ApiOperation({ summary: 'Get top 100 ranking leaderboard' })
  async getLeaderboard(@Req() req: Request) {
    const data = await this.leaderboardService.getTop(100);
    return ApiResponse.success(data, 'OK', HttpStatus.OK, req.url);
  }

  @Get('transactions')
  @Permissions('read:ranking')
  @ApiOperation({ summary: 'Get current user point transactions' })
  async getTransactions(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Query() query: RankingTransactionQueryDto,
  ) {
    const data = await this.rankingService.listTransactions(
      userId,
      query.page,
      query.limit,
    );
    return ApiResponse.success(data, 'OK', HttpStatus.OK, req.url);
  }
}
