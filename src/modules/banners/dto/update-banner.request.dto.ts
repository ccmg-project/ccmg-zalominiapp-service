import { PartialType } from '@nestjs/mapped-types';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { CreateBannerRequestDto } from './create-banner.request.dto';

export class UpdateBannerRequestDto extends PartialType(
  CreateBannerRequestDto,
) {
  @ApiPropertyOptional({
    description: 'URL ảnh mới khi không upload file',
    example: 'https://cdn.example.com/banners/banner.png',
  })
  @IsString()
  @IsOptional()
  imageUrl?: string;
}
