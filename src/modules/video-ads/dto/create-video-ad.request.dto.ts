import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsEnum,
  IsNumber,
  IsDateString,
  Min,
  IsUrl,
} from 'class-validator';
import { Type } from 'class-transformer';
import { VideoAdPosition, VideoAdStatus } from '../schemas/video-ad.schema';

export class CreateVideoAdRequestDto {
  @ApiProperty({ example: 'Video quảng cáo 1' })
  @IsString()
  title: string;

  @ApiProperty({ example: 'Mô tả video quảng cáo', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ example: 'https://example.com/video.mp4', required: false })
  @IsString()
  @IsUrl()
  @IsOptional()
  videoUrl?: string;

  @ApiProperty({ example: 'https://example.com/target', required: false })
  @IsString()
  @IsUrl()
  @IsOptional()
  linkUrl?: string;

  @ApiProperty({
    description: 'Trạng thái',
    enum: VideoAdStatus,
    default: VideoAdStatus.INACTIVE,
    required: false,
  })
  @IsEnum(VideoAdStatus)
  @IsOptional()
  status?: VideoAdStatus;

  @ApiProperty({
    description: 'Độ ưu tiên hiển thị',
    default: 0,
    required: false,
  })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @IsOptional()
  order?: number;

  @ApiProperty({
    description: 'Vị trí hiển thị',
    enum: VideoAdPosition,
    default: VideoAdPosition.HOME,
    required: false,
  })
  @IsEnum(VideoAdPosition)
  @IsOptional()
  position?: VideoAdPosition;

  @ApiProperty({ example: '2026-03-16T08:25:00.000Z', required: false })
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiProperty({ example: '2026-04-19T08:26:00.000Z', required: false })
  @IsDateString()
  @IsOptional()
  endDate?: string;

  @ApiProperty({
    description: 'Thời điểm thực hiện tự động bật',
    required: false,
  })
  @IsDateString()
  @IsOptional()
  autoStartExecutedAt?: string;

  @ApiProperty({
    description: 'Thời điểm thực hiện tự động tắt',
    required: false,
  })
  @IsDateString()
  @IsOptional()
  autoEndExecutedAt?: string;
}
