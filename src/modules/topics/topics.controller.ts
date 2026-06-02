import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBearerAuth,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TopicService } from './services/topic.service';
import { TopicQueryRequestDto } from './dto/request/topic-query.request.dto';
import { ApiResponse as AppApiResponse } from '../../common/response/api-response';

@ApiTags('topics')
@ApiBearerAuth()
// @UseGuards(JwtAuthGuard)
@Controller('courses/:courseId/topics')
export class TopicController {
  constructor(private readonly topicService: TopicService) { }

  @Get()
  @ApiOperation({ summary: 'Get all topics of a course (paginated)' })
  @ApiParam({ name: 'courseId', description: 'Course ID', type: String })
  @ApiResponse({ status: 200, description: 'Paginated list of topics' })
  @ApiResponse({ status: 400, description: 'Invalid Course ID' })
  @ApiResponse({ status: 404, description: 'Course not found' })
  async getTopics(
    @Param('courseId') courseId: string,
    @Query() query: TopicQueryRequestDto,
    @Req() req: Request,
  ) {
    const data = await this.topicService.findTopicsByCourseId(courseId, query);
    return AppApiResponse.success(
      data,
      'Topics retrieved successfully',
      200,
      req.url,
    );
  }

  @Get(':topicId')
  @ApiOperation({ summary: 'Get topic detail' })
  @ApiParam({ name: 'courseId', description: 'Course ID', type: String })
  @ApiParam({ name: 'topicId', description: 'Topic ID', type: String })
  @ApiResponse({ status: 200, description: 'Topic detail' })
  @ApiResponse({ status: 400, description: 'Invalid Course ID or Topic ID' })
  @ApiResponse({ status: 404, description: 'Course or Topic not found' })
  async getTopicById(
    @Param('courseId') courseId: string,
    @Param('topicId') topicId: string,
    @Req() req: Request,
  ) {
    const data = await this.topicService.findTopicById(courseId, topicId);
    return AppApiResponse.success(
      data,
      'Topic retrieved successfully',
      200,
      req.url,
    );
  }
}
