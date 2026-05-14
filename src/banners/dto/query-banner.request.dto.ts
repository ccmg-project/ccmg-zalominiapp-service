import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import {
  BANNER_POSITIONS,
  BANNER_STATUSES,
  type BannerPosition,
  type BannerStatus,
} from './create-banner.request.dto';

export class QueryBannerRequestDto {
  @ApiProperty({
    description: 'Lọc theo vị trí hiển thị',
    enum: BANNER_POSITIONS,
    required: false,
  })
  @IsEnum(BANNER_POSITIONS)
  @IsOptional()
  position?: BannerPosition;

  @ApiProperty({
    description: 'Lọc theo trạng thái (chỉ dành cho Admin)',
    enum: BANNER_STATUSES,
    required: false,
  })
  @IsEnum(BANNER_STATUSES)
  @IsOptional()
  status?: BannerStatus;
}
