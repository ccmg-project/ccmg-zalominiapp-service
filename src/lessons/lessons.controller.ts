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
import { LessonService } from './services/lesson.service';
import { LessonQueryRequestDto } from './dto/request/lesson-query.request.dto';
import { ApiResponse as AppApiResponse } from '../common/response/api-response';

@ApiTags('lessons')
@ApiBearerAuth()
// @UseGuards(JwtAuthGuard)
@Controller('courses/:courseId/topics/:topicId/lessons')
export class LessonController {
  constructor(private readonly lessonService: LessonService) {}

  @Get()
  @ApiOperation({ summary: 'Get all lessons of a topic (paginated)' })
  @ApiParam({ name: 'courseId', description: 'Course ID', type: String })
  @ApiParam({ name: 'topicId', description: 'Topic ID', type: String })
  @ApiResponse({ status: 200, description: 'Paginated list of lessons' })
  @ApiResponse({ status: 400, description: 'Invalid Course ID or Topic ID' })
  @ApiResponse({ status: 404, description: 'Course or Topic not found' })
  async getLessons(
    @Param('courseId') courseId: string,
    @Param('topicId') topicId: string,
    @Query() query: LessonQueryRequestDto,
    @Req() req: Request,
  ) {
    const data = await this.lessonService.findLessonsByTopicId(
      courseId,
      topicId,
      query,
    );
    return AppApiResponse.success(
      data,
      'Lessons retrieved successfully',
      200,
      req.url,
    );
  }
}
