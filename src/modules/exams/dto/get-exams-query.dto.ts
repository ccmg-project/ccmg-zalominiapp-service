import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { ExamCategory, ExamStatus } from 'src/modules/exams/public-api';

export class GetExamsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ExamCategory })
  @IsOptional()
  @IsEnum(ExamCategory)
  category?: ExamCategory;

  @ApiPropertyOptional({ enum: ExamStatus })
  @IsOptional()
  @IsEnum(ExamStatus)
  status?: ExamStatus;
}
