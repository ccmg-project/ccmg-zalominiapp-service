import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsEnum,
  IsBoolean,
  IsArray,
  ArrayUnique,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ExamCategory } from 'src/modules/exams/schemas/exam.schema';

export class UpdateEssayRequestDto {
  @ApiPropertyOptional({
    description: 'Nội dung bài luận',
    example: 'Hợp đồng dân sự là sự thỏa thuận giữa các bên...',
    minLength: 10,
    maxLength: 50000,
  })
  @IsOptional()
  @IsString()
  @MinLength(10, { message: 'Nội dung phải có ít nhất 10 ký tự' })
  @MaxLength(50000, { message: 'Nội dung không được vượt quá 50000 ký tự' })
  content?: string;

  @ApiPropertyOptional({
    description: 'Tag phân loại bài luận',
    example: 'hợp đồng',
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MaxLength(100, { message: 'Tag không được vượt quá 100 ký tự' })
  tag?: string;

  @ApiPropertyOptional({
    description: 'Danh mục bài luận',
    enum: ExamCategory,
    example: ExamCategory.CHUYEN_MON,
  })
  @IsOptional()
  @IsEnum(ExamCategory, {
    message: `Danh mục phải là một trong: ${Object.values(ExamCategory).join(', ')}`,
  })
  category?: ExamCategory;

  @ApiPropertyOptional({
    description: 'Danh sách từ khóa',
    type: [String],
    example: ['hợp đồng', 'dân sự', 'bồi thường'],
  })
  @IsOptional()
  @IsArray({ message: 'Keywords phải là mảng' })
  @IsString({ each: true, message: 'Mỗi keyword phải là chuỗi' })
  @ArrayUnique({ message: 'Keywords không được trùng lặp' })
  keywords?: string[];

  @ApiPropertyOptional({
    description: 'Bài luận đã được xác minh chưa',
    example: true,
  })
  @IsOptional()
  @IsBoolean({ message: 'isVerified phải là boolean' })
  isVerified?: boolean;

  @ApiPropertyOptional({
    description: 'Bài luận đang cập nhật theo luật mới',
    example: false,
  })
  @IsOptional()
  @IsBoolean({ message: 'isLawUpdating phải là boolean' })
  isLawUpdating?: boolean;
}
