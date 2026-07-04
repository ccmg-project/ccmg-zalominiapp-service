import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import type { RankingPointRules } from '../interfaces/ranking.interface';

export class TierConfigDto {
  @IsString()
  code: string;

  @IsString()
  name: string;

  @IsInt()
  @Min(0)
  threshold: number;

  @IsInt()
  @Min(0)
  order: number;
}

export class LearningStreakRuleDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  '3'?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  '7'?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  '15'?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  '30'?: number;
}

export class MockExamMilestoneRuleDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  '50'?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  '70'?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  '90'?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  '100'?: number;
}

export class RankingPointRulesDto implements Partial<
  Omit<RankingPointRules, 'learningStreak' | 'mockExamMilestones'>
> {
  @IsOptional()
  @IsInt()
  @Min(0)
  dailyLogin?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  videoLessonComplete?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  interactiveLessonComplete?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  correctQuestion?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => MockExamMilestoneRuleDto)
  mockExamMilestones?: Record<string, number>;

  @IsOptional()
  @IsInt()
  @Min(0)
  miniGameComplete?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  miniGameFirstCompletionBonus?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  miniGamePerfectBonus?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => LearningStreakRuleDto)
  learningStreak?: Record<string, number>;
}

export class UpdateRankingConfigDto {
  @ApiPropertyOptional({ type: [TierConfigDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TierConfigDto)
  tiers?: TierConfigDto[];

  @ApiPropertyOptional({ default: 3000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  dailyPointCap?: number;

  @ApiPropertyOptional({ type: RankingPointRulesDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => RankingPointRulesDto)
  pointRules?: RankingPointRulesDto;
}
