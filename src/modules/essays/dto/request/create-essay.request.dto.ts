import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsOptional,
  IsBoolean,
  IsArray,
  ArrayUnique,
  MaxLength,
  MinLength,
  IsInt,
  Min,
  Max,
  ValidateNested,
  ArrayMaxSize,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ExamCategory } from 'src/modules/exams/schemas/exam.schema';

export class EssayAnnotationRequestDto {
  @ApiProperty({
    description: 'Thuật ngữ được chú thích trong nội dung',
    example: 'hợp đồng',
  })
  @IsString()
  @IsNotEmpty({ message: 'Thuật ngữ chú thích không được để trống' })
  term: string;

  @ApiPropertyOptional({
    description: 'ID thuật ngữ trong từ điển pháp lý',
    example: '664a1b2c3d4e5f6a7b8c9d0e',
  })
  @IsOptional()
  @IsString()
  dictionaryId?: string;

  @ApiPropertyOptional({
    description: 'Vị trí bắt đầu của vùng chú thích trong content',
    example: 0,
  })
  @IsOptional()
  @IsInt({ message: 'startIndex phải là số nguyên' })
  @Min(0, { message: 'startIndex không được âm' })
  startIndex?: number;

  @ApiPropertyOptional({
    description: 'Vị trí kết thúc của vùng chú thích trong content',
    example: 8,
  })
  @IsOptional()
  @IsInt({ message: 'endIndex phải là số nguyên' })
  @Min(1, { message: 'endIndex phải lớn hơn 0' })
  endIndex?: number;
}

export class CreateEssayRequestDto {
  @ApiProperty({
    description: 'Nội dung bài luận',
    example: 'Hợp đồng dân sự là sự thỏa thuận giữa các bên...',
    minLength: 10,
    maxLength: 50000,
  })
  @IsString()
  @IsNotEmpty({ message: 'Nội dung không được để trống' })
  @MinLength(10, { message: 'Nội dung phải có ít nhất 10 ký tự' })
  @MaxLength(50000, { message: 'Nội dung không được vượt quá 50000 ký tự' })
  content: string;

  @ApiPropertyOptional({
    description: 'Tag phân loại bài luận',
    example: 'hợp đồng',
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MaxLength(100, { message: 'Tag không được vượt quá 100 ký tự' })
  tag?: string;

  @ApiProperty({
    description: 'Danh mục bài luận',
    enum: ExamCategory,
    example: ExamCategory.CHUYEN_MON,
  })
  @IsEnum(ExamCategory, {
    message: `Danh mục phải là một trong: ${Object.values(ExamCategory).join(', ')}`,
  })
  category: ExamCategory;

  @ApiPropertyOptional({
    description: 'Số chuyên đề của câu tự luận, từ 1 đến 14 nếu có phân loại',
    example: 3,
    minimum: 1,
    maximum: 14,
  })
  @IsOptional()
  @IsInt({ message: 'topicNumber phải là số nguyên' })
  @Min(1, { message: 'topicNumber phải từ 1 đến 14' })
  @Max(14, { message: 'topicNumber phải từ 1 đến 14' })
  topicNumber?: number | null;

  @ApiPropertyOptional({
    description: 'Danh sách từ khóa',
    type: [String],
    example: ['hợp đồng', 'dân sự', 'bồi thường'],
    isArray: true,
  })
  @IsOptional()
  @IsArray({ message: 'Keywords phải là mảng' })
  @IsString({ each: true, message: 'Mỗi keyword phải là chuỗi' })
  @ArrayUnique({ message: 'Keywords không được trùng lặp' })
  keywords?: string[];

  @ApiPropertyOptional({
    description: 'Bài luận đã được xác minh chưa',
    example: false,
    default: false,
  })
  @IsOptional()
  @IsBoolean({ message: 'isVerified phải là boolean' })
  isVerified?: boolean;

  @ApiPropertyOptional({
    description: 'Bài luận đang cập nhật theo luật mới',
    example: false,
    default: false,
  })
  @IsOptional()
  @IsBoolean({ message: 'isLawUpdating phải là boolean' })
  isLawUpdating?: boolean;

  @ApiPropertyOptional({
    description: 'Đánh dấu câu tự luận ưu tiên',
    example: false,
    default: false,
  })
  @IsOptional()
  @IsBoolean({ message: 'isPriority phải là boolean' })
  isPriority?: boolean;

  @ApiPropertyOptional({
    description: 'Danh sách chú thích thuật ngữ trong nội dung',
    type: [EssayAnnotationRequestDto],
    default: [],
  })
  @IsOptional()
  @IsArray({ message: 'annotations phải là mảng' })
  @ArrayMaxSize(100, { message: 'annotations không được vượt quá 100 mục' })
  @ValidateNested({ each: true })
  @Type(() => EssayAnnotationRequestDto)
  annotations?: EssayAnnotationRequestDto[];
}
