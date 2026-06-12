import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ApprovalActionDto {
  @ApiPropertyOptional({
    description: 'Ghi chú của người duyệt khi approve, reject hoặc retry.',
    example: 'Dữ liệu hợp lệ.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reviewNote?: string;
}
