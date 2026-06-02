import {
  IsEnum,
  IsNotEmpty,
  IsString,
  IsBoolean,
  ValidateNested,
  IsOptional,
  IsArray,
  IsNumber,
  IsMongoId,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExamCategory } from '../../../exams/schemas/exam.schema';
import { QuestionStatus } from '../../schemas/question.schema';
import { Types } from 'mongoose';

class OptionDto {
  @ApiProperty({ example: 'A', description: 'Mã lựa chọn (A, B, C, D...)' })
  @IsNotEmpty()
  @IsString()
  key: string;

  @ApiProperty({ example: 'Hà Nội', description: 'Nội dung lựa chọn' })
  @IsNotEmpty()
  @IsString()
  text: string;

  @ApiProperty({ example: true, description: 'Đánh dấu đây là đáp án đúng' })
  @IsNotEmpty()
  @IsBoolean()
  isCorrect: boolean;

  @ApiPropertyOptional({
    example: 'voices/options/option-a.mp3',
    description:
      'S3 object key dung de generate presigned URL cho file am thanh cua lua chon',
  })
  @IsOptional()
  @IsString()
  audioKey?: string;
}

class AnnotationDto {
  @ApiProperty({ example: 'Khoản 1 Điều 2' })
  @IsString()
  term: string;

  @ApiProperty({ example: '69cbaf98270e52308bc7dd21' })
  @IsMongoId()
  @Transform(({ value }) => (value ? new Types.ObjectId(value) : value))
  dictionaryId: Types.ObjectId;

  @ApiProperty({ example: 8 })
  @IsNumber()
  startIndex: number;

  @ApiProperty({ example: 38 })
  @IsNumber()
  endIndex: number;

  @ApiProperty({ example: 'explanation' })
  @IsString()
  field: string;

  @ApiPropertyOptional({ example: null })
  @IsOptional()
  @IsNumber()
  optionIndex?: number;
}

class LastEditedByDto {
  @ApiProperty({ example: '69a95ef19138373c31112972' })
  @IsMongoId()
  @Transform(({ value }) => (value ? new Types.ObjectId(value) : value))
  id: Types.ObjectId;

  @ApiProperty({ example: 'admin' })
  @IsString()
  username: string;

  @ApiProperty({ example: 'Admin Boss' })
  @IsString()
  displayName: string;
}

export class CreateQuestionDto {
  @ApiProperty({
    example: 'Thủ đô của Việt Nam là gì?',
    description: 'Nội dung câu hỏi',
  })
  @IsNotEmpty()
  @IsString()
  content: string;

  @ApiProperty({ type: [OptionDto], description: 'Danh sách các lựa chọn' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OptionDto)
  options: OptionDto[];

  @ApiProperty({
    enum: ExamCategory,
    example: ExamCategory.CO_SO,
    description: 'Danh mục câu hỏi',
  })
  @IsNotEmpty()
  @IsEnum(ExamCategory)
  category: ExamCategory;

  @ApiPropertyOptional({
    example: 'Hà Nội là thủ đô của Việt Nam từ năm 1945.',
    description: 'Giải thích cho câu hỏi',
  })
  @IsOptional()
  @IsString()
  explanation?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isLawUpdating?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPriority?: boolean;

  @ApiPropertyOptional({ default: '' })
  @IsOptional()
  @IsString()
  youtubeUrl?: string;

  @ApiPropertyOptional({
    example: 'questions/audio/question-123.mp3',
    description:
      'S3 object key dùng để generate presigned URL cho file âm thanh của câu hỏi',
  })
  @IsOptional()
  @IsString()
  audioKey?: string;

  @ApiPropertyOptional({ type: [AnnotationDto], default: [] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AnnotationDto)
  annotations?: AnnotationDto[];

  @ApiPropertyOptional({ enum: QuestionStatus, default: QuestionStatus.ACTIVE })
  @IsOptional()
  @IsEnum(QuestionStatus)
  status?: string;

  @ApiPropertyOptional({ example: 9 })
  @IsOptional()
  @IsNumber()
  topicNumber?: number;

  @ApiPropertyOptional({ type: LastEditedByDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => LastEditedByDto)
  lastEditedBy?: LastEditedByDto;
}
