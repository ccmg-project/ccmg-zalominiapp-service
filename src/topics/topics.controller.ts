import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam } from '@nestjs/swagger';
import { TopicService } from './services/topic.service';
import { TopicResponseDto } from './dto/topic-response.dto';
import { TopicQueryDto } from './dto/topic-query.dto';

@ApiTags('topics')
@Controller('courses/:courseId/topics')
export class TopicController {
  constructor(private readonly topicService: TopicService) {}

  @Get()
  @ApiOperation({ summary: 'Get all topics of a course (paginated)' })
  @ApiParam({ name: 'courseId', description: 'Course ID', type: String })
  @ApiResponse({
    status: 200,
    description: 'Paginated list of topics',
    type: [TopicResponseDto],
  })
  @ApiResponse({ status: 400, description: 'Invalid Course ID' })
  @ApiResponse({ status: 404, description: 'Course not found' })
  getTopics(
    @Param('courseId') courseId: string,
    @Query() query: TopicQueryDto,
  ) {
    return this.topicService.getTopicsByCourseId(courseId, query);
  }

  @Get(':topicId')
  @ApiOperation({ summary: 'Get topic detail' })
  @ApiParam({ name: 'courseId', description: 'Course ID', type: String })
  @ApiParam({ name: 'topicId', description: 'Topic ID', type: String })
  @ApiResponse({
    status: 200,
    description: 'Topic detail',
    type: TopicResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid Course ID or Topic ID' })
  @ApiResponse({ status: 404, description: 'Course or Topic not found' })
  getTopicById(
    @Param('courseId') courseId: string,
    @Param('topicId') topicId: string,
  ) {
    return this.topicService.getTopicById(courseId, topicId);
  }
}
