import {
  IsEnum,
  IsNotEmpty,
  IsString,
  IsNumber,
  ValidateNested,
  IsOptional,
  IsArray,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ExamCategory, ExamStatus } from 'src/modules/exams/public-api';

class ExamQuestionDto {
  @IsNotEmpty()
  @IsString()
  questionId: string;

  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  order: number; // Added order to match Schema

  @IsOptional()
  @IsNumber()
  point?: number; // Made point optional as it's not in Schema yet
}

export class CreateExamDto {
  @IsNotEmpty()
  @IsString()
  name: string; // Renamed from title to match Schema

  @IsOptional()
  @IsString()
  description?: string;

  @IsNotEmpty()
  @IsEnum(ExamCategory)
  category: ExamCategory;

  @IsNotEmpty()
  @IsNumber()
  @Min(1)
  time: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExamQuestionDto)
  questions: ExamQuestionDto[];

  @IsOptional()
  @IsEnum(ExamStatus)
  status?: ExamStatus;
}
