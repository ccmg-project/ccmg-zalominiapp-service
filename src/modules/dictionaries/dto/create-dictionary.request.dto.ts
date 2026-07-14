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
  @IsString({ message: 'Thuật ngữ phải là một chuỗi ký tự.' })
  @MinLength(1, { message: 'Thuật ngữ không được để trống.' })
  @MaxLength(500, { message: 'Thuật ngữ không được vượt quá 500 ký tự.' })
  term: string;

  @ApiProperty({
    description: 'Nội dung giải thích hiển thị cho thuật ngữ.',
    maxLength: 10000,
  })
  @Transform(({ value }) => normalizeMultilineContent(value))
  @IsString({ message: 'Định nghĩa phải là một chuỗi ký tự.' })
  @MinLength(1, { message: 'Định nghĩa không được để trống.' })
  @MaxLength(10000, { message: 'Định nghĩa không được vượt quá 10000 ký tự.' })
  definition: string;
}

export class DictionaryTranslationsDto {
  @ApiPropertyOptional({
    description: 'Bản dịch Tiếng Việt',
    type: () => DictionaryTranslationDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => DictionaryTranslationDto)
  vi?: DictionaryTranslationDto;

  @ApiPropertyOptional({
    description: 'Bản dịch Tiếng Anh',
    type: () => DictionaryTranslationDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => DictionaryTranslationDto)
  en?: DictionaryTranslationDto;
}

export class CreateDictionaryRequestDto {
  @ApiProperty({
    description: 'Các bản dịch của thuật ngữ theo ngôn ngữ (vi, en...).',
    type: DictionaryTranslationsDto,
  })
  @IsObject({ message: 'Danh sách bản dịch phải là một đối tượng.' })
  @ValidateNested()
  @Type(() => DictionaryTranslationsDto)
  translations: DictionaryTranslationsDto;

  @ApiPropertyOptional({
    description: 'Tự động quét và gắn chú thích vào question/essay.',
    default: false,
  })
  @IsOptional()
  @IsBoolean({
    message: 'Trạng thái tự động gắn chú thích phải là kiểu boolean.',
  })
  autoAnnotateEnabled?: boolean = false;
}
