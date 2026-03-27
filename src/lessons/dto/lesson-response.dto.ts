import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class LessonResponseDto {
  @ApiProperty({ description: 'Lesson ID' })
  _id: string;

  @ApiProperty({ description: 'Topic ID that this lesson belongs to' })
  topicId: string;

  @ApiProperty({ description: 'Lesson name' })
  name: string;

  @ApiProperty({ description: 'Lesson content' })
  content: string;

  @ApiPropertyOptional({ description: 'YouTube video URL' })
  videoUrl: string;

  @ApiProperty({ description: 'Display order' })
  order: number;

  @ApiProperty({ description: 'Created timestamp' })
  createdAt: Date;

  @ApiProperty({ description: 'Updated timestamp' })
  updatedAt: Date;
}
