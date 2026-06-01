import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExamCategory } from '../../exams/schemas/exam.schema';

export class CreateCustomExamDto {
  @ApiProperty({
    example: 'Đề thi tự luyện Cơ Sở',
    description: 'Tên đề thi tùy chỉnh',
  })
  @IsNotEmpty()
  @IsString()
  name: string;

  @ApiProperty({
    enum: ExamCategory,
    example: ExamCategory.CO_SO,
    description: 'Phân loại đề thi',
  })
  @IsNotEmpty()
  @IsEnum(ExamCategory)
  category: ExamCategory;

  @ApiPropertyOptional({
    example: 45,
    description: 'Thời gian làm bài (phút)',
    minimum: 1,
  })
  @IsOptional()
  @IsNumber()
  @Min(1)
  time?: number;
}
