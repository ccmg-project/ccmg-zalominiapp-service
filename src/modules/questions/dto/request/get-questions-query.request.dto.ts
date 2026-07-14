import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';
import { ExamCategory } from 'src/modules/exams/public-api';
import {
  QuestionLanguage,
  QuestionStatus,
} from '../../schemas/question.schema';

export class GetQuestionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: ExamCategory,
    description: 'Lọc theo danh mục câu hỏi.',
  })
  @IsOptional()
  @IsEnum(ExamCategory)
  category?: ExamCategory;

  @ApiPropertyOptional({
    enum: QuestionStatus,
    description: 'Lọc theo trạng thái câu hỏi.',
  })
  @IsOptional()
  @IsEnum(QuestionStatus)
  status?: QuestionStatus;

  @ApiPropertyOptional({ example: 9, description: 'Lọc theo chuyên đề.' })
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(14)
  topicNumber?: number;

  @ApiPropertyOptional({
    example: 'thủ đô',
    description: 'Từ khóa tìm trong nội dung câu hỏi.',
  })
  @IsOptional()
  @IsString()
  keyword?: string;

  @ApiPropertyOptional({
    enum: QuestionLanguage,
    default: QuestionLanguage.VI,
    description: 'NgÃ´n ngá»¯ render ná»™i dung cÃ¢u há»i.',
  })
  @IsOptional()
  @IsEnum(QuestionLanguage)
  lang?: QuestionLanguage;
}
