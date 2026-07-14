import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsObject,
  IsNotEmptyObject,
  IsOptional,
  IsString,
  ValidateNested,
  IsEnum,
} from 'class-validator';
import { ExamCategory } from 'src/modules/exams/public-api';
import { QuestionTranslationsDto } from './create-question.request.dto';

export class CheckDuplicateQuestionRequestDto {
  @ApiProperty({ type: QuestionTranslationsDto })
  @IsNotEmptyObject()
  @IsObject()
  @ValidateNested()
  @Type(() => QuestionTranslationsDto)
  translations: QuestionTranslationsDto;

  @ApiProperty({ enum: ExamCategory, example: ExamCategory.CO_SO })
  @IsEnum(ExamCategory)
  category: ExamCategory;

  @ApiPropertyOptional({ example: '69cbaf98270e52308bc7dd21' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  excludeId?: string;

  @ApiPropertyOptional({ example: 'A' })
  @Transform(({ value }) =>
    String(value ?? '')
      .trim()
      .toUpperCase(),
  )
  @IsOptional()
  @IsString()
  correctAnswerId?: string;
}
