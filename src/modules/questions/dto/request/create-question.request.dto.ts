import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNotEmptyObject,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ExamCategory } from 'src/modules/exams/public-api';
import {
  QuestionAnnotationField,
  QuestionStatus,
} from '../../schemas/question.schema';

export class QuestionOptionDto {
  @ApiPropertyOptional({ example: '64f8f1c2e4a7c9d9a1b2c3d4' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  _id?: string;

  @ApiPropertyOptional({ example: '64f8f1c2e4a7c9d9a1b2c3d4' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  id?: string;

  @ApiPropertyOptional({ example: '64f8f1c2e4a7c9d9a1b2c3d4' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  optionId?: string;

  @ApiProperty({ example: 'A', description: 'Mã lựa chọn, ví dụ A, B, C, D.' })
  @Transform(({ value, obj }) =>
    String(value ?? obj?.label ?? '')
      .trim()
      .toUpperCase(),
  )
  @IsOptional()
  @IsString()
  key?: string;

  @ApiPropertyOptional({
    example: 'A',
    description: 'Alias cũ của key, chỉ dùng để tương thích dữ liệu admin.',
  })
  @Transform(({ value }) =>
    String(value ?? '')
      .trim()
      .toUpperCase(),
  )
  @IsOptional()
  @IsString()
  label?: string;

  @ApiProperty({ example: 'Hà Nội', description: 'Nội dung lựa chọn.' })
  @Transform(({ value }) =>
    String(value ?? '')
      .normalize('NFC')
      .trim(),
  )
  @IsNotEmpty()
  @IsString()
  text: string;

  @ApiProperty({ example: true, description: 'Đánh dấu đáp án đúng.' })
  @IsBoolean()
  isCorrect: boolean;

  @ApiPropertyOptional({
    example: 'voice2/questions/question-id/options/A.mp3',
  })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  audioKey?: string;
}

export class QuestionAnnotationDto {
  @ApiProperty({ example: 'Khoản 1 Điều 2' })
  @Transform(({ value }) =>
    String(value ?? '')
      .normalize('NFC')
      .trim(),
  )
  @IsNotEmpty()
  @IsString()
  term: string;

  @ApiPropertyOptional({ example: '69cbaf98270e52308bc7dd21' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  dictionaryId?: string;

  @ApiProperty({ example: 8 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  startIndex: number;

  @ApiProperty({ example: 38 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  endIndex: number;

  @ApiProperty({
    enum: QuestionAnnotationField,
    example: QuestionAnnotationField.EXPLANATION,
  })
  @IsEnum(QuestionAnnotationField)
  field: QuestionAnnotationField;

  @ApiPropertyOptional({ example: null })
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(0)
  optionIndex?: number | null;
}

export class QuestionLastEditedByDto {
  @ApiPropertyOptional({ example: '69a95ef19138373c31112972' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  id?: string;

  @ApiPropertyOptional({ example: 'admin' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  username?: string;

  @ApiPropertyOptional({ example: 'Admin Boss' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  displayName?: string;
}

export class QuestionTranslationAnswerDto {
  @ApiProperty({ example: 'A' })
  @Transform(({ value }) =>
    String(value ?? '')
      .trim()
      .toUpperCase(),
  )
  @IsNotEmpty({ message: 'ID đáp án không được để trống.' })
  @IsString()
  id: string;

  @ApiProperty({ example: 'Hà Nội' })
  @Transform(({ value }) =>
    String(value ?? '')
      .normalize('NFC')
      .trim(),
  )
  @IsNotEmpty({ message: 'Nội dung đáp án không được để trống.' })
  @IsString()
  text: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  audioKey?: string;
}

export class QuestionTranslationDto {
  @ApiProperty({ example: 'Thủ đô của Việt Nam là gì?' })
  @Transform(({ value }) =>
    String(value ?? '')
      .normalize('NFC')
      .trim(),
  )
  @IsNotEmpty({ message: 'Nội dung câu hỏi không được để trống.' })
  @IsString()
  @MaxLength(10000)
  content: string;

  @ApiProperty({ type: [QuestionTranslationAnswerDto] })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => QuestionTranslationAnswerDto)
  answers: QuestionTranslationAnswerDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  explanation?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  audioKey?: string;

  @ApiPropertyOptional({ type: [QuestionAnnotationDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuestionAnnotationDto)
  annotations?: QuestionAnnotationDto[];
}

export class QuestionTranslationsDto {
  @ApiPropertyOptional({ type: () => QuestionTranslationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => QuestionTranslationDto)
  vi?: QuestionTranslationDto;

  @ApiPropertyOptional({ type: () => QuestionTranslationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => QuestionTranslationDto)
  en?: QuestionTranslationDto;

  @ApiPropertyOptional({ type: () => QuestionTranslationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => QuestionTranslationDto)
  th?: QuestionTranslationDto;

  @ApiPropertyOptional({ type: () => QuestionTranslationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => QuestionTranslationDto)
  ko?: QuestionTranslationDto;

  @ApiPropertyOptional({ type: () => QuestionTranslationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => QuestionTranslationDto)
  zh?: QuestionTranslationDto;
}

export class CreateQuestionDto {
  @ApiProperty({ example: 'A' })
  @Transform(({ value }) =>
    String(value ?? '')
      .trim()
      .toUpperCase(),
  )
  @IsNotEmpty({ message: 'Bạn phải chọn một đáp án đúng.' })
  @IsString()
  correctAnswerId: string;

  @ApiProperty({ type: QuestionTranslationsDto })
  @IsNotEmptyObject(
    { nullable: false },
    { message: 'Cấu trúc đa ngôn ngữ không được để trống.' },
  )
  @IsObject()
  @ValidateNested()
  @Type(() => QuestionTranslationsDto)
  translations: QuestionTranslationsDto;

  @ApiProperty({ enum: ExamCategory, example: ExamCategory.CO_SO })
  @IsEnum(ExamCategory)
  category: ExamCategory;

  @ApiPropertyOptional({ example: 9 })
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(14)
  topicNumber?: number | null;

  @ApiPropertyOptional({ enum: QuestionStatus, default: QuestionStatus.ACTIVE })
  @IsOptional()
  @IsEnum(QuestionStatus)
  status?: QuestionStatus;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isLawUpdating?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPriority?: boolean;

  @ApiPropertyOptional({ default: '' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  youtubeUrl?: string;

  @ApiPropertyOptional({ type: QuestionLastEditedByDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => QuestionLastEditedByDto)
  lastEditedBy?: QuestionLastEditedByDto;
}
