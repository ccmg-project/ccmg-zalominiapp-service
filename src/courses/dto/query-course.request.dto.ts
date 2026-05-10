import { IsOptional, IsString, IsBooleanString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class QueryCourseRequestDto {
  @ApiPropertyOptional({ example: '1,2,3' })
  @IsOptional()
  @IsString()
  ids?: string;

  @ApiPropertyOptional({
    example: 'true',
    description: 'Filter courses that have exams',
  })
  @IsOptional()
  @IsBooleanString()
  hasExams?: string;

  @ApiPropertyOptional({ example: 'asc', enum: ['asc', 'desc'] })
  @IsOptional()
  sortByCreatedAt?: 'asc' | 'desc';
}
