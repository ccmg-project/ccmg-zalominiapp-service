import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import {
  normalizeMultilineContent,
  normalizeQuestionContent,
} from '../../../../common/utils/text-sanitizer.util';

export class CreateTopicRequestDto {
  @ApiProperty({
    description: 'Tên chủ đề hiển thị trong nhóm nội dung.',
    example: 'Pháp luật đại cương',
    maxLength: 255,
  })
  @Transform(({ value }) => normalizeQuestionContent(value))
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  topicName: string;

  @ApiProperty({
    description: 'Mô tả ngắn về nội dung của chủ đề.',
    example: 'Các kiến thức nền tảng cần nắm trước khi làm câu hỏi.',
    maxLength: 2000,
  })
  @Transform(({ value }) => normalizeMultilineContent(value))
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  description: string;
}
