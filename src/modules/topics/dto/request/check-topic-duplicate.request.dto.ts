import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsMongoId,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { normalizeQuestionContent } from '../../../../common/utils/text-sanitizer.util';

export class CheckTopicDuplicateRequestDto {
  @ApiProperty({
    description: 'Tên chủ đề cần kiểm tra trùng trong cùng category.',
    example: 'Pháp luật đại cương',
  })
  @Transform(({ value }) => normalizeQuestionContent(value))
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name: string;

  @ApiPropertyOptional({
    description: 'ID chủ đề cần bỏ qua khi kiểm tra trong luồng cập nhật.',
  })
  @IsOptional()
  @IsMongoId()
  excludeId?: string;
}
