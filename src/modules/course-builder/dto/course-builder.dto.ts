import {
  IsString,
  IsOptional,
  IsObject,
  IsEnum,
  Matches,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateCourseBuilderDto {
  @ApiProperty({ description: 'Tên khóa học / dự án' })
  @IsString()
  name: string;

  @ApiPropertyOptional({ description: 'Tag phân loại' })
  @IsString()
  @IsOptional()
  tag?: string;

  @ApiPropertyOptional({ description: 'Tiêu đề hiển thị của dự án' })
  @IsString()
  @IsOptional()
  title?: string;

  @ApiPropertyOptional({ description: 'Mô tả ngắn gọn về dự án' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ description: 'Đường dẫn ảnh đại diện (thumbnail)' })
  @IsString()
  @IsOptional()
  thumbnail?: string;
}

export class UpdateCourseBuilderDto {
  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  tag?: string;

  @ApiPropertyOptional({ description: 'Dữ liệu thiết kế bản nháp (dạng chuỗi JSON)' })
  @IsString()
  @IsOptional()
  draftDesignData?: string;

  @ApiPropertyOptional({ description: 'Dữ liệu thiết kế đã xuất bản (dạng chuỗi JSON)' })
  @IsString()
  @IsOptional()
  publishedDesignData?: string;

  @ApiPropertyOptional({ description: 'Tiêu đề hiển thị của dự án' })
  @IsString()
  @IsOptional()
  title?: string;

  @ApiPropertyOptional({ description: 'Mô tả ngắn gọn về dự án' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ description: 'Đường dẫn ảnh đại diện (thumbnail)' })
  @IsString()
  @IsOptional()
  thumbnail?: string;

  @ApiPropertyOptional()
  @IsEnum(['draft', 'published', 'archived'])
  @IsOptional()
  status?: string;
}

export class PublishCourseBuilderDto {
  @ApiProperty({ description: 'Tên miền phụ để xuất bản (subdomain)' })
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'Tên miền phụ không hợp lệ',
  })
  subdomain: string;
}

export class CloneCourseBuilderDto {
  @ApiProperty({ description: 'Tên dự án mới' })
  @IsString()
  name: string;
}
