import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, IsUUID } from 'class-validator';

export class ConfirmDictionaryImportRequestDto {
  @ApiProperty({
    description: 'Mã phiên preview trả về từ API quét file import.',
  })
  @IsString()
  @IsUUID()
  previewId: string;

  @ApiPropertyOptional({
    description:
      'Chạy confirm import bằng job nền để tránh timeout request khi dữ liệu lớn.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => {
    // Chuẩn hóa boolean từ JSON body hoặc form body, tránh Boolean("false") thành true.
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    if (typeof value === 'string') {
      return ['true', '1', 'yes', 'y'].includes(value.trim().toLowerCase());
    }
    return Boolean(value);
  })
  async?: boolean;
}
