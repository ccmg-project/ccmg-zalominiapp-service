import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  normalizeMultilineContent,
  normalizeQuestionContent,
} from '../../../common/utils/text-sanitizer.util';

export class CreateDictionaryRequestDto {
  @ApiProperty({
    description: 'Thuật ngữ cần chú thích trong câu hỏi.',
    maxLength: 500,
  })
  @Transform(({ value }) => normalizeQuestionContent(value))
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  term: string;

  @ApiProperty({
    description: 'Nội dung giải thích hiển thị cho thuật ngữ.',
    maxLength: 10000,
  })
  @Transform(({ value }) => normalizeMultilineContent(value))
  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  definition: string;

  @ApiPropertyOptional({
    description: 'Tự động quét và gắn chú thích vào question/essay.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  autoAnnotateEnabled?: boolean = false;
}
