// src/auth/dto/zalo-login.dto.ts
import { IsString, IsOptional, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

class ZaloUserInfoDto {
  @IsString()
  zaloId: string;

  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  avatar?: string;
}

export class ZaloLoginRequestDto {
  @IsString()
  accessToken: string;

  @IsOptional()
  @IsString()
  phoneToken?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => ZaloUserInfoDto)
  userInfo?: ZaloUserInfoDto;
}
