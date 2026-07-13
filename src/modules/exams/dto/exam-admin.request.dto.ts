import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExamCategory, ExamStatus } from 'src/modules/exams/public-api';

export class ExamQuestionInputDto {
  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @Min(1)
  order: number;

  @ApiProperty({ example: '665f0f7f1f1a101d11111111' })
  @IsMongoId()
  questionId: string;
}

export class CreateAdminExamRequestDto {
  @ApiProperty({ example: 'Đề thi cơ sở số 01' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(120)
  @Transform(({ value }) =>
    String(value ?? '')
      .trim()
      .replace(/\s+/g, ' '),
  )
  name: string;

  @ApiProperty({ example: 60, description: 'Thời gian làm bài theo phút.' })
  @Type(() => Number)
  @Min(1)
  @Max(10080)
  time: number;

  @ApiPropertyOptional({ enum: ExamStatus })
  @IsOptional()
  @IsEnum(ExamStatus)
  status?: ExamStatus;

  @ApiProperty({ type: [ExamQuestionInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ExamQuestionInputDto)
  questions: ExamQuestionInputDto[];
}

export class CreateMultipleChoiceExamRequestDto extends CreateAdminExamRequestDto {}

export class UpdateMultipleChoiceExamRequestDto extends CreateAdminExamRequestDto {}

export class BulkUpdateExamStatusRequestDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @IsMongoId({ each: true })
  examIds: string[];

  @ApiProperty({ enum: ExamStatus })
  @IsEnum(ExamStatus)
  status: ExamStatus;

  @ApiPropertyOptional({
    description: 'Bật xử lý nền khi danh sách bộ đề lớn.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    const normalized = String(value ?? '')
      .trim()
      .toLowerCase();
    return ['1', 'true', 'yes', 'y', 'on'].includes(normalized);
  })
  async?: boolean;
}

export class CheckDuplicateExamQueryDto {
  @ApiProperty({ example: 'Đề thi cơ sở số 01' })
  @IsString()
  @IsNotEmpty()
  @Transform(({ value }) => String(value ?? '').trim())
  name: string;

  @ApiProperty({
    description: 'Category/context đang kiểm tra.',
    enum: ExamCategory,
  })
  @IsEnum(ExamCategory)
  contextId: ExamCategory;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  excludeId?: string;
}
