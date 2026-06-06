import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUUID } from 'class-validator';

export class ConfirmDictionaryImportRequestDto {
  @ApiProperty({
    description: 'Mã phiên preview trả về từ API quét file import.',
  })
  @IsString()
  @IsUUID()
  previewId: string;
}
