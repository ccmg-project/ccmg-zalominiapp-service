import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  normalizeMultilineContent,
  normalizeQuestionContent,
} from '../../../common/utils/text-sanitizer.util';

export class DictionaryTranslationDto {
  @ApiProperty({
    description: 'Thuật ngữ cần chú thích.',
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
}

export class CreateDictionaryRequestDto {
  @ApiProperty({
    description: 'Các bản dịch của thuật ngữ theo ngôn ngữ (vi, en...).',
    type: 'object',
    additionalProperties: {
      type: 'object',
      properties: {
        term: { type: 'string' },
        definition: { type: 'string' },
      },
    },
  })
  @IsObject()
  @ValidateNested({ each: true })
  @Type(() => DictionaryTranslationDto)
  translations: Record<string, DictionaryTranslationDto>;

  @ApiPropertyOptional({
    description: 'Tự động quét và gắn chú thích vào question/essay.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  autoAnnotateEnabled?: boolean = false;
}
