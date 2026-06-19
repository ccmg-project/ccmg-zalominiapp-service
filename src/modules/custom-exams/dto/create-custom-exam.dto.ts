import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExamCategory } from '../../exams/schemas/exam.schema';

export class CreateCustomExamDto {
  @ApiPropertyOptional({
    example: 'Bài thi Thời gian tạo 18/06/2026',
    description: 'Custom exam display name',
  })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiProperty({
    enum: ExamCategory,
    example: ExamCategory.CO_SO,
    description: 'Exam category',
  })
  @IsNotEmpty()
  @IsEnum(ExamCategory)
  category: ExamCategory;

  @ApiPropertyOptional({
    example: 120,
    description: 'Exam duration in minutes',
    minimum: 1,
  })
  @IsOptional()
  @IsNumber()
  @Min(1)
  time?: number;
}

class CustomExamAnswerDto {
  @ApiProperty({ example: '665f7f089e66a7a195b4c001' })
  @IsString()
  @IsNotEmpty()
  questionId: string;

  @ApiPropertyOptional({ example: 'A' })
  @IsOptional()
  @IsString()
  chosenOption?: string;

  @ApiPropertyOptional({ example: ['A', 'B', 'C', 'D'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  displayOrder?: string[];
}

export class SubmitCustomExamDto {
  @ApiPropertyOptional({
    example: 'De thi tu luyen Co So',
    description: 'Display name saved into exam history',
  })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiProperty({
    enum: ExamCategory,
    example: ExamCategory.CO_SO,
    description: 'Custom exam category',
  })
  @IsNotEmpty()
  @IsEnum(ExamCategory)
  category: ExamCategory;

  @ApiProperty({
    example: 1200,
    description: 'Time taken in seconds',
  })
  @IsNotEmpty()
  @IsNumber()
  timeTakenSeconds: number;

  @ApiProperty({
    example: ['665f7f089e66a7a195b4c001'],
    description: 'Question order displayed to the user',
  })
  @IsArray()
  @IsString({ each: true })
  questionOrder: string[];

  @ApiProperty({
    type: [CustomExamAnswerDto],
    description: 'User answers',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CustomExamAnswerDto)
  userAnswers: CustomExamAnswerDto[];

  @ApiPropertyOptional({ example: '2024-04-06T09:00:00Z' })
  @IsOptional()
  @IsDateString()
  startedAt?: string;
}
