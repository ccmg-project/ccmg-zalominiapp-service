import {
  IsString,
  IsEnum,
  IsOptional,
  IsUrl,
  IsNumber,
  IsDateString,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AnnouncementStatus } from 'src/modules/announcements/schemas/announcement.schema';

export class CreateAnnouncementRequestDto {
  @ApiProperty({
    example: 'Thông báo bảo trì',
    description: 'Tiêu đề thông báo',
  })
  @IsString()
  title: string;

  @ApiPropertyOptional({
    example: 'https://example.com/promo',
    description: 'Đường dẫn liên kết',
  })
  @IsOptional()
  @IsUrl()
  targetUrl?: string;

  @ApiProperty({
    example: 'popup',
    description: 'Loại thông báo (popup, banner, etc.)',
  })
  @IsString()
  type: string;

  @ApiPropertyOptional({
    enum: AnnouncementStatus,
    example: AnnouncementStatus.ACTIVE,
    description: 'Trạng thái thông báo',
  })
  @IsOptional()
  @IsEnum(AnnouncementStatus)
  status?: AnnouncementStatus;

  @ApiPropertyOptional({
    example: 1,
    description: 'Thứ tự ưu tiên',
  })
  @IsOptional()
  @IsNumber()
  order?: number;

  @ApiPropertyOptional({
    example: '2024-01-01T00:00:00Z',
    description: 'Ngày bắt đầu hiển thị',
  })
  @IsOptional()
  @IsDateString()
  startDate?: Date;

  @ApiPropertyOptional({
    example: '2024-12-31T23:59:59Z',
    description: 'Ngày kết thúc hiển thị',
  })
  @IsOptional()
  @IsDateString()
  endDate?: Date;
}
