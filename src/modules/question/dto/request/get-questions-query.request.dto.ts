import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from 'src/common/dto/pagination-query.dto';
import { ExamCategory } from 'src/modules/exams/schemas/exam.schema';
import { QuestionStatus } from '../../schemas/question.schema';

export class GetQuestionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ExamCategory })
  @IsOptional()
  @IsEnum(ExamCategory)
  category?: ExamCategory;

  @ApiPropertyOptional({ enum: QuestionStatus })
  @IsOptional()
  @IsString() // status trong schema đang để là string
  status?: string;
}
