import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { VideoAdPosition, VideoAdStatus } from '../schemas/video-ad.schema';

export class QueryVideoAdRequestDto {
  @ApiPropertyOptional({
    description: 'Lọc theo vị trí hiển thị',
    enum: VideoAdPosition,
  })
  @IsEnum(VideoAdPosition)
  @IsOptional()
  position?: VideoAdPosition;

  @ApiPropertyOptional({
    description: 'Lọc theo trạng thái, chỉ dùng cho danh sách quản trị',
    enum: VideoAdStatus,
  })
  @IsEnum(VideoAdStatus)
  @IsOptional()
  status?: VideoAdStatus;

  @ApiPropertyOptional({
    description: 'Từ khóa tìm kiếm theo tiêu đề',
  })
  @IsString()
  @IsOptional()
  search?: string;
}
