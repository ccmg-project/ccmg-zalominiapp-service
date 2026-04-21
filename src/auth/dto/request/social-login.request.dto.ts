// src/auth/dto/request/social-login.request.dto.ts
import { IsEnum, IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export enum SocialProvider {
  GOOGLE = 'google',
  FACEBOOK = 'facebook',
}

export class SocialLoginRequestDto {
  @ApiProperty({ enum: SocialProvider, example: 'google' })
  @IsEnum(SocialProvider)
  provider: SocialProvider;

  @ApiProperty({ example: 'eyJhbGci...' })
  @IsString()
  @IsNotEmpty()
  token: string;
}
