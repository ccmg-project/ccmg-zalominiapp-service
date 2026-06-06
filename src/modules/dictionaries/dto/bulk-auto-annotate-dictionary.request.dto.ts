import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsBoolean, IsMongoId } from 'class-validator';

export class BulkAutoAnnotateDictionaryRequestDto {
  @ApiProperty({
    description: 'Danh sách ID từ điển cần bật/tắt auto annotate.',
    type: [String],
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsMongoId({ each: true })
  dictionaryIds: string[];

  @ApiProperty({ description: 'Trạng thái auto annotate cần áp dụng.' })
  @IsBoolean()
  enabled: boolean;
}
