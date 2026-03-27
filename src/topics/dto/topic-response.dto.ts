import { ApiProperty } from '@nestjs/swagger';

export class TopicResponseDto {
  @ApiProperty({ description: 'Topic ID' })
  _id: string;

  @ApiProperty({ description: 'Course ID that this topic belongs to' })
  courseId: string;

  @ApiProperty({ description: 'Topic name' })
  name: string;

  @ApiProperty({ description: 'Topic description' })
  description: string;

  @ApiProperty({ description: 'Display order' })
  order: number;

  @ApiProperty({ description: 'Created timestamp' })
  createdAt: Date;

  @ApiProperty({ description: 'Updated timestamp' })
  updatedAt: Date;
}
