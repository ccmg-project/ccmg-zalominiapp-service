import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';

function parseBooleanFlag(value: unknown, defaultValue = true): boolean {
  if (value === undefined || value === null || value === '')
    return defaultValue;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['1', 'true', 'yes', 'y', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'n', 'off'].includes(normalized)) return false;
  }
  return defaultValue;
}

export class QueryTtsAbbreviationRequestDto {
  @ApiPropertyOptional({
    description: 'Bao gồm cả cấu hình đã tắt để phục vụ màn quản trị.',
    default: true,
  })
  @IsOptional()
  @Transform(({ value }) => parseBooleanFlag(value, true))
  @IsBoolean()
  includeInactive?: boolean = true;
}
