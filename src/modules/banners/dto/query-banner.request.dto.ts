import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional } from 'class-validator';
import { BannerPosition, BannerStatus } from '../schemas/banner.schema';
import { BANNER_POSITIONS, BANNER_STATUSES } from './create-banner.request.dto';

export class QueryActiveBannerRequestDto {
  @ApiPropertyOptional({
    description: 'Lọc theo vị trí hiển thị',
    enum: BANNER_POSITIONS,
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsEnum(BannerPosition)
  @IsOptional()
  position?: BannerPosition;
}

export class QueryBannerRequestDto extends QueryActiveBannerRequestDto {
  @ApiPropertyOptional({
    description: 'Lọc theo trạng thái, chỉ dùng cho màn quản trị',
    enum: BANNER_STATUSES,
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEnum(BannerStatus)
  @IsOptional()
  status?: BannerStatus;
}
