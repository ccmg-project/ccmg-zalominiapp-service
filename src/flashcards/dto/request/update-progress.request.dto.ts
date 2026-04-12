import { IsBoolean, IsOptional } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateProgressRequestDto {
  @ApiPropertyOptional({
    description: 'Đánh dấu thẻ',
    example: true,
  })
  @IsOptional()
  @IsBoolean({ message: 'isMarked phải là boolean' })
  isMarked?: boolean;

  @ApiPropertyOptional({
    description: 'Đã hoàn thành',
    example: false,
  })
  @IsOptional()
  @IsBoolean({ message: 'isCompleted phải là boolean' })
  isCompleted?: boolean;
}
