import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsEnum,
  IsNumber,
  IsDateString,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export const BANNER_POSITIONS = ['HOME', 'COURSE_HUB', 'EXAM_HUB', 'POPUP'];
export const BANNER_STATUSES = ['active', 'inactive'];

export type BannerPosition = (typeof BANNER_POSITIONS)[number];
export type BannerStatus = (typeof BANNER_STATUSES)[number];

export class CreateBannerRequestDto {
  @ApiProperty({ example: 'Banner khai giảng tháng 6', required: false })
  @IsString()
  @IsOptional()
  title?: string;

  @ApiProperty({
    description: 'Trạng thái banner',
    enum: BANNER_STATUSES,
    default: 'active',
    required: false,
  })
  @IsEnum(BANNER_STATUSES)
  @IsOptional()
  status?: BannerStatus;

  @ApiProperty({ description: 'Độ ưu tiên hiển thị (số lớn hơn = trước)', default: 0, required: false })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @IsOptional()
  order?: number;

  @ApiProperty({
    description: 'Vị trí hiển thị banner',
    enum: BANNER_POSITIONS,
    default: 'HOME',
    required: false,
  })
  @IsEnum(BANNER_POSITIONS)
  @IsOptional()
  position?: BannerPosition;

  @ApiProperty({ example: '2025-06-01T00:00:00.000Z', required: false })
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiProperty({ example: '2025-06-30T23:59:59.000Z', required: false })
  @IsDateString()
  @IsOptional()
  endDate?: string;

  @ApiProperty({ description: 'Thời điểm thực hiện tự động bật', required: false })
  @IsDateString()
  @IsOptional()
  autoStartExecutedAt?: string;

  @ApiProperty({ description: 'Thời điểm thực hiện tự động tắt', required: false })
  @IsDateString()
  @IsOptional()
  autoEndExecutedAt?: string;
}
