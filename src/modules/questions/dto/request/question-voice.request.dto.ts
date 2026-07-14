import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export enum QuestionVoiceTargetType {
  QUESTION = 'question',
  OPTION = 'option',
}

export class CreateQuestionVoiceTtsJobRequestDto {
  @ApiProperty({ description: 'Nội dung cần chuyển thành giọng đọc.' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsString()
  text: string;

  @ApiPropertyOptional({ description: 'Mã giọng đọc EverAI.' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  voiceCode?: string;

  @ApiPropertyOptional({
    default: 1,
    minimum: 0.5,
    maximum: 2,
    description: 'Tốc độ đọc, nằm trong khoảng 0.5 - 2.',
  })
  @Type(() => Number)
  @IsOptional()
  @IsNumber()
  @Min(0.5)
  @Max(2)
  speedRate?: number;

  @ApiPropertyOptional({ description: 'ID câu hỏi đang tạo audio.' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  questionId?: string;

  @ApiPropertyOptional({
    enum: QuestionVoiceTargetType,
    default: QuestionVoiceTargetType.QUESTION,
    description: 'Vị trí gắn audio: câu hỏi hoặc một đáp án.',
  })
  @IsOptional()
  @IsEnum(QuestionVoiceTargetType)
  targetType?: QuestionVoiceTargetType;

  @ApiPropertyOptional({ description: 'ID đáp án khi targetType là option.' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  optionId?: string;

  @ApiPropertyOptional({
    description: 'Mã ngôn ngữ đang thao tác (VD: vi, en).',
  })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  language?: string;
}

export class CommitQuestionVoiceTtsJobRequestDto {
  @ApiProperty({ description: 'ID câu hỏi cần gắn audio.' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsString()
  questionId: string;

  @ApiPropertyOptional({
    enum: QuestionVoiceTargetType,
    default: QuestionVoiceTargetType.QUESTION,
    description: 'Vị trí gắn audio: câu hỏi hoặc một đáp án.',
  })
  @IsOptional()
  @IsEnum(QuestionVoiceTargetType)
  targetType?: QuestionVoiceTargetType;

  @ApiPropertyOptional({ description: 'ID đáp án khi targetType là option.' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  optionId?: string;

  @ApiPropertyOptional({
    description: 'Mã ngôn ngữ đang thao tác (VD: vi, en).',
  })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  language?: string;
}

export class UploadQuestionVoiceFileRequestDto extends CommitQuestionVoiceTtsJobRequestDto {}
