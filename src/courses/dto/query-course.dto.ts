import { IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class QueryCourseDto {
  @ApiPropertyOptional({ example: '1,2,3' })
  @IsOptional()
  @IsString()
  ids?: string;

  @IsOptional()
  hasExams?: string;

  @IsOptional()
  sortByCreatedAt?: 'asc' | 'desc';
}
