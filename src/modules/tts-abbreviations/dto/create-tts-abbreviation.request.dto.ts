import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { normalizeQuestionContent } from '../../../common/utils/text-sanitizer.util';

export class CreateTtsAbbreviationRequestDto {
  @ApiProperty({
    description: 'Từ viết tắt cần thay thế trước khi tạo giọng đọc.',
    maxLength: 120,
  })
  @Transform(({ value }) => normalizeQuestionContent(value))
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  abbreviation: string;

  @ApiProperty({
    description: 'Nội dung đầy đủ được dùng để thay thế từ viết tắt.',
    maxLength: 1000,
  })
  @Transform(({ value }) => normalizeQuestionContent(value))
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  expansion: string;

  @ApiPropertyOptional({
    description: 'Cho phép áp dụng cấu hình thay thế trong pipeline TTS.',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean = true;

  @ApiPropertyOptional({
    description: 'Mức ưu tiên thay thế, số lớn được xử lý trước.',
    default: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-1000)
  @Max(1000)
  priority?: number = 0;
}
