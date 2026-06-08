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
import { AnnouncementStatus } from '../../schemas/announcement.schema';

export class CreateAnnouncementRequestDto {
  @ApiProperty({
    example: 'Thông báo bảo trì',
    description: 'Tiêu đề thông báo',
  })
  @IsString()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({
    example: 'https://example.com/promo',
    description: 'Đường dẫn khi người dùng bấm vào thông báo',
  })
  @IsOptional()
  @IsUrl()
  targetUrl?: string;

  @ApiPropertyOptional({
    example: 'news',
    description: 'Loại thông báo, ví dụ news, exam hoặc system',
  })
  @IsString()
  @MaxLength(50)
  @IsOptional()
  type?: string;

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
    description: 'Thứ tự hiển thị, số nhỏ hiển thị trước',
  })
  @Type(() => Number)
  @IsOptional()
  @IsNumber()
  @Min(0)
  order?: number;

  @ApiPropertyOptional({
    example: '2026-01-01T00:00:00Z',
    description: 'Ngày bắt đầu hiển thị',
  })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({
    example: '2026-12-31T23:59:59Z',
    description: 'Ngày kết thúc hiển thị',
  })
  @IsOptional()
  @IsDateString()
  endDate?: string;
}
