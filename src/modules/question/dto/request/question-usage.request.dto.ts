import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

export class SyncQuestionExamHistoryRequestDto {
  @ApiPropertyOptional({
    default: true,
    description: 'Chạy đồng bộ nền để tránh timeout khi lịch sử thi lớn.',
  })
  @IsOptional()
  @IsBoolean()
  async?: boolean;
}
