import {
  IsString,
  IsArray,
  IsOptional,
  IsBoolean,
  IsEnum,
} from 'class-validator';
import { ExamCategory } from '../../exams/schemas/exam.schema';

export class CreateEssayDto {
  @IsString()
  content: string;

  @IsOptional()
  @IsString()
  tag?: string;

  @IsEnum(ExamCategory)
  category: ExamCategory;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];

  @IsOptional()
  @IsBoolean()
  isVerified?: boolean;

  @IsOptional()
  @IsBoolean()
  isLawUpdating?: boolean;
}
