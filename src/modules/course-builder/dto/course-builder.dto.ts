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

  @ApiPropertyOptional()
  @IsObject()
  @IsOptional()
  draftDesignData?: Record<string, any>;

  @ApiPropertyOptional()
  @IsObject()
  @IsOptional()
  publishedDesignData?: Record<string, any>;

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
