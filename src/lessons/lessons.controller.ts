import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam } from '@nestjs/swagger';
import { LessonService } from './services/lesson.service';
import { LessonResponseDto } from './dto/lesson-response.dto';
import { LessonQueryDto } from './dto/lesson-query.dto';

@ApiTags('lessons')
@Controller('courses/:courseId/topics/:topicId/lessons')
export class LessonController {
  constructor(private readonly lessonService: LessonService) {}

  @Get()
  @ApiOperation({ summary: 'Get all lessons of a topic (paginated)' })
  @ApiParam({ name: 'courseId', description: 'Course ID', type: String })
  @ApiParam({ name: 'topicId', description: 'Topic ID', type: String })
  @ApiResponse({
    status: 200,
    description: 'Paginated list of lessons',
    type: [LessonResponseDto],
  })
  @ApiResponse({ status: 400, description: 'Invalid Course ID or Topic ID' })
  @ApiResponse({ status: 404, description: 'Course or Topic not found' })
  getLessons(
    @Param('courseId') courseId: string,
    @Param('topicId') topicId: string,
    @Query() query: LessonQueryDto,
  ) {
    return this.lessonService.getLessonsByTopicId(courseId, topicId, query);
  }
}
