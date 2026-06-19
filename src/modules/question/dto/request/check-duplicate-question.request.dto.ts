import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ExamCategory } from '../../../exams/schemas/exam.schema';
import { QuestionOptionDto } from './create-question.request.dto';

export class CheckDuplicateQuestionRequestDto {
  @ApiProperty({ example: 'Thủ đô của Việt Nam là gì?' })
  @Transform(({ value }) => String(value ?? '').normalize('NFC').trim())
  @IsString()
  @MaxLength(10000)
  content: string;

  @ApiProperty({ enum: ExamCategory, example: ExamCategory.CO_SO })
  @IsEnum(ExamCategory)
  category: ExamCategory;

  @ApiPropertyOptional({ type: [QuestionOptionDto], default: [] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => QuestionOptionDto)
  options?: QuestionOptionDto[];

  @ApiPropertyOptional({ example: '69cbaf98270e52308bc7dd21' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  excludeId?: string;
}
