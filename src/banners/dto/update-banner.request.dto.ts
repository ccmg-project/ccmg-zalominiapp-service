import { PartialType } from '@nestjs/mapped-types';
import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsOptional, IsUrl } from 'class-validator';
import { CreateBannerRequestDto } from './create-banner.request.dto';

export class UpdateBannerRequestDto extends PartialType(CreateBannerRequestDto) {
  @ApiProperty({
    description: 'URL ảnh mới (chỉ truyền nếu không upload file)',
    required: false,
  })
  @IsString()
  @IsUrl()
  @IsOptional()
  imageUrl?: string;
}
