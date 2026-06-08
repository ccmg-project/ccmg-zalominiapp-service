import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsMongoId,
  IsNumber,
  ValidateNested,
  Min,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ReorderAnnouncementItemDto {
  @ApiProperty({ example: '665f6a9a8a2f4b1c2d3e4f50' })
  @IsMongoId()
  id: string;

  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  order: number;
}

export class ReorderAnnouncementsRequestDto {
  @ApiProperty({ type: [ReorderAnnouncementItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReorderAnnouncementItemDto)
  updates: ReorderAnnouncementItemDto[];
}
