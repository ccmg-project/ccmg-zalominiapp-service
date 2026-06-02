import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsMongoId, ArrayMinSize } from 'class-validator';

export class BulkBookmarkDto {
  @ApiProperty({
    type: [String],
    description: 'Danh sách ID của các câu hỏi (Question IDs)',
    example: ['66442211aabbccddeeff1122', '66442211aabbccddeeff3344'],
  })
  @IsArray()
  @IsMongoId({ each: true })
  @ArrayMinSize(1)
  ids: string[];
}
