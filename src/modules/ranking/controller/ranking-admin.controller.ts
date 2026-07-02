import { Body, Controller, Get, HttpStatus, Patch, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiResponse } from 'src/common/response/api-response';
import { Permissions } from 'src/modules/permissions/decorators/permission.decorator';
import { UpdateRankingConfigDto } from '../dto/update-ranking-config.dto';
import { RankingConfigService } from '../services/ranking-config.service';

@ApiTags('Admin Ranking')
@ApiBearerAuth()
@Controller('v1/admin/ranking')
export class RankingAdminController {
  constructor(private readonly rankingConfigService: RankingConfigService) {}

  @Get('config')
  @Permissions('read:ranking-config')
  @ApiOperation({ summary: 'Get ranking configuration' })
  async getConfig(@Req() req: Request) {
    const data = await this.rankingConfigService.getConfig();
    return ApiResponse.success(data, 'OK', HttpStatus.OK, req.url);
  }

  @Patch('config')
  @Permissions('update:ranking-config')
  @ApiOperation({ summary: 'Update ranking configuration' })
  async updateConfig(@Req() req: Request, @Body() dto: UpdateRankingConfigDto) {
    const data = await this.rankingConfigService.updateConfig(dto);
    return ApiResponse.success(
      data,
      'Ranking config updated successfully',
      HttpStatus.OK,
      req.url,
    );
  }
}
