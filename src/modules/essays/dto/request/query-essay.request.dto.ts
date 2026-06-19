import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsEnum } from 'class-validator';
import { ExamCategory } from 'src/modules/exams/schemas/exam.schema';

export class GetEssaysQueryDto {
  @ApiPropertyOptional({
    description: 'Lọc theo danh mục (category)',
    enum: ExamCategory,
    example: ExamCategory.CHUYEN_MON,
  })
  @IsOptional()
  @IsEnum(ExamCategory, {
    message: `category phải là một trong: ${Object.values(ExamCategory).join(', ')}`,
  })
  category?: ExamCategory;

  @ApiPropertyOptional({
    description: 'Tìm kiếm theo từ khóa trong nội dung và keywords',
    example: 'hợp đồng dân sự',
  })
  @IsOptional()
  @IsString({ message: 'search phải là chuỗi' })
  search?: string;
}
