import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  normalizeMultilineContent,
  normalizeQuestionContent,
} from '../../../../common/utils/text-sanitizer.util';

export class CreateLessonRequestDto {
  @ApiProperty({
    description: 'Tên bài học hiển thị trong chủ đề.',
    example: 'Bài 1: Tổng quan',
    maxLength: 255,
  })
  @Transform(({ value }) => normalizeQuestionContent(value))
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  lessonName: string;

  @ApiProperty({
    description: 'Mô tả ngắn của bài học.',
    example: 'Giới thiệu phạm vi kiến thức và mục tiêu học tập.',
    maxLength: 2000,
  })
  @Transform(({ value }) => normalizeMultilineContent(value))
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  description: string;

  @ApiProperty({
    description: 'Nội dung HTML của bài học.',
    example: '<p>Nội dung bài học</p>',
  })
  @IsString()
  @MinLength(1)
  content: string;

  @ApiProperty({
    description: 'URL hình ảnh đại diện của bài học.',
    example: 'https://cdn.example.com/lessons/lesson-1.png',
  })
  @IsString()
  @IsUrl()
  @MinLength(1)
  imageUrl: string;

  @ApiPropertyOptional({
    description:
      'Thứ tự hiển thị trong chủ đề. Nếu bỏ trống hệ thống tự lấy thứ tự tiếp theo.',
    example: 1,
    minimum: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  order?: number;
}
