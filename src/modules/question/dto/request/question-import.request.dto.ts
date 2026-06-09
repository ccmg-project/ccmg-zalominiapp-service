import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class PreviewQuestionImportRequestDto {
  @ApiPropertyOptional({
    description: 'Tên sheet cần đọc, bỏ trống để dùng sheet đầu tiên.',
  })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsOptional()
  @IsString()
  sheetName?: string;
}

export class ConfirmQuestionImportRequestDto {
  @ApiProperty({ description: 'ID phiên preview import cần xác nhận.' })
  @Transform(({ value }) => String(value ?? '').trim())
  @IsString()
  previewId: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Chạy confirm nền để tránh timeout khi file lớn.',
  })
  @IsOptional()
  @IsBoolean()
  async?: boolean;
}
