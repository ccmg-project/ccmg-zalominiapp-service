import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

export type AnnouncementListStatus = 'active' | 'inactive' | 'expired';

export class QueryAnnouncementRequestDto {
  @ApiPropertyOptional({
    description:
      'Lọc danh sách theo trạng thái quản trị hoặc trạng thái hết hạn',
    enum: ['active', 'inactive', 'expired'],
  })
  @IsString()
  @IsIn(['active', 'inactive', 'expired'])
  @IsOptional()
  status?: AnnouncementListStatus;
}
