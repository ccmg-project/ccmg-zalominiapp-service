import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsEnum, IsString } from 'class-validator';
import { VideoAdPosition, VideoAdStatus } from '../schemas/video-ad.schema';

export class QueryVideoAdRequestDto {
  @ApiProperty({
    description: 'Lọc theo vị trí',
    enum: VideoAdPosition,
    required: false,
  })
  @IsEnum(VideoAdPosition)
  @IsOptional()
  position?: VideoAdPosition;

  @ApiProperty({
    description: 'Lọc theo trạng thái',
    enum: VideoAdStatus,
    required: false,
  })
  @IsEnum(VideoAdStatus)
  @IsOptional()
  status?: VideoAdStatus;

  @ApiProperty({
    description: 'Từ khóa tìm kiếm (theo title)',
    required: false,
  })
  @IsString()
  @IsOptional()
  search?: string;
}

