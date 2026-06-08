import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { BannerPosition, BannerStatus } from '../schemas/banner.schema';

export const BANNER_POSITIONS = Object.values(BannerPosition);
export const BANNER_STATUSES = Object.values(BannerStatus);

export class CreateBannerRequestDto {
  @ApiProperty({ example: 'Banner khai giảng tháng 6' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({ example: 'Thông tin chương trình khuyến mãi mới' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({ example: 'https://example.com/landing-page' })
  @IsString()
  @IsNotEmpty()
  linkUrl: string;

  @ApiPropertyOptional({
    description: 'Trạng thái banner',
    enum: BANNER_STATUSES,
    default: BannerStatus.ACTIVE,
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEnum(BannerStatus)
  @IsOptional()
  status?: BannerStatus;

  @ApiPropertyOptional({
    description: 'Độ ưu tiên hiển thị, số lớn hơn được ưu tiên hơn',
    default: 0,
  })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @IsOptional()
  order?: number;

  @ApiPropertyOptional({
    description: 'Vị trí hiển thị banner',
    enum: BANNER_POSITIONS,
    default: BannerPosition.HOME,
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsEnum(BannerPosition)
  @IsOptional()
  position?: BannerPosition;

  @ApiPropertyOptional({ example: '2025-06-01T00:00:00.000Z' })
  @IsDateString()
  @IsOptional()
  startDate?: string | null;

  @ApiPropertyOptional({ example: '2025-06-30T23:59:59.000Z' })
  @IsDateString()
  @IsOptional()
  endDate?: string | null;
}
