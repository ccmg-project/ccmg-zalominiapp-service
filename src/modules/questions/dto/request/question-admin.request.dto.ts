import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { QuestionStatus } from '../../schemas/question.schema';

export class CheckQuestionExistenceRequestDto {
  @ApiProperty({
    type: [String],
    description: 'Danh sách nội dung câu hỏi cần kiểm tra trùng.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  contents: string[];

  @ApiPropertyOptional({
    description: 'ID câu hỏi hiện tại khi kiểm tra update.',
  })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  excludeId?: string;
}

export class BulkQuestionIdsRequestDto {
  @ApiProperty({
    type: [String],
    description: 'Danh sách ID câu hỏi cần xử lý.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  questionIds: string[];

  @ApiPropertyOptional({
    default: false,
    description: 'Chạy nền để tránh timeout khi danh sách lớn.',
  })
  @IsOptional()
  @IsBoolean()
  async?: boolean;
}

export class BulkUpdateQuestionTopicRequestDto extends BulkQuestionIdsRequestDto {
  @ApiProperty({
    example: 9,
    description: 'Chuyên đề cần gán cho các câu hỏi.',
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(14)
  topicNumber: number;
}

export class BulkUpdateQuestionStatusRequestDto extends BulkQuestionIdsRequestDto {
  @ApiProperty({
    enum: QuestionStatus,
    description: 'Trạng thái mới của các câu hỏi.',
  })
  @IsEnum(QuestionStatus)
  status: QuestionStatus;
}

export class BulkDeleteQuestionRequestDto extends BulkQuestionIdsRequestDto {
  @ApiPropertyOptional({
    example: 9,
    description: 'Chuyên đề dùng để kiểm tra phạm vi xóa nếu FE gửi kèm.',
  })
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(14)
  topicNumber?: number;
}
