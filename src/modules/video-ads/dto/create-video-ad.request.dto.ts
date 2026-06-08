import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { VideoAdPosition, VideoAdStatus } from '../schemas/video-ad.schema';

export class CreateVideoAdRequestDto {
  @ApiProperty({ example: 'Video quảng cáo 1' })
  @IsString()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ example: 'Mô tả video quảng cáo' })
  @IsString()
  @MaxLength(5000)
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ example: 'https://example.com/video.mp4' })
  @IsString()
  @IsUrl()
  @IsOptional()
  videoUrl?: string;

  @ApiPropertyOptional({ example: 'https://example.com/target' })
  @IsString()
  @IsUrl()
  @IsOptional()
  linkUrl?: string;

  @ApiPropertyOptional({
    description: 'Trạng thái hiển thị',
    enum: VideoAdStatus,
    default: VideoAdStatus.ACTIVE,
  })
  @IsEnum(VideoAdStatus)
  @IsOptional()
  status?: VideoAdStatus;

  @ApiPropertyOptional({
    description: 'Thứ tự hiển thị, số lớn được ưu tiên hơn',
    default: 0,
  })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @IsOptional()
  order?: number;

  @ApiPropertyOptional({
    description: 'Vị trí hiển thị',
    enum: VideoAdPosition,
    default: VideoAdPosition.HOME,
  })
  @IsEnum(VideoAdPosition)
  @IsOptional()
  position?: VideoAdPosition;

  @ApiPropertyOptional({ example: '2026-03-16T08:25:00.000Z' })
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-04-19T08:26:00.000Z' })
  @IsDateString()
  @IsOptional()
  endDate?: string;

  @ApiPropertyOptional({
    description: 'Thời điểm đã xử lý tự động bật theo lịch',
  })
  @IsDateString()
  @IsOptional()
  autoStartExecutedAt?: string;

  @ApiPropertyOptional({
    description: 'Thời điểm đã xử lý tự động tắt theo lịch',
  })
  @IsDateString()
  @IsOptional()
  autoEndExecutedAt?: string;
}
