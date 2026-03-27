import { IsOptional, IsBoolean } from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

/** Whitelisted sort fields for lessons */
export const LESSON_SORT_FIELDS = ['order', 'createdAt', 'name'] as const;
export type LessonSortField = (typeof LESSON_SORT_FIELDS)[number];

export class LessonQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Filter lessons that have a video URL (true) or not (false)',
    example: true,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  })
  @IsBoolean()
  hasVideo?: boolean;
}
