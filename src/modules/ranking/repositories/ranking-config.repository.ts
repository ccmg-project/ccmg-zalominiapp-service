import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { RankingConfigRepositoryUpdate } from '../interfaces/ranking-repository.interface';
import {
  RankingConfig,
  RankingConfigDocument,
} from '../schemas/ranking-config.schema';

@Injectable()
export class RankingConfigRepository {
  constructor(
    @InjectModel(RankingConfig.name)
    private readonly rankingConfigModel: Model<RankingConfigDocument>,
  ) {}

  async getOrCreateDefault(defaults: RankingConfig): Promise<RankingConfig> {
    return this.rankingConfigModel
      .findOneAndUpdate(
        { key: defaults.key },
        { $setOnInsert: defaults },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      )
      .lean()
      .exec();
  }

  async updateDefault(
    key: string,
    update: RankingConfigRepositoryUpdate,
    defaults: RankingConfig,
  ): Promise<RankingConfig> {
    const setOnInsert: Partial<RankingConfig> = { key: defaults.key };
    if (update.tiers === undefined) {
      setOnInsert.tiers = defaults.tiers;
    }
    if (update.dailyPointCap === undefined) {
      setOnInsert.dailyPointCap = defaults.dailyPointCap;
    }
    if (update.pointRules === undefined) {
      setOnInsert.pointRules = defaults.pointRules;
    }

    return this.rankingConfigModel
      .findOneAndUpdate(
        { key },
        {
          $set: update,
          $setOnInsert: setOnInsert,
        },
        { upsert: true, new: true, runValidators: true },
      )
      .lean()
      .exec();
  }
}
