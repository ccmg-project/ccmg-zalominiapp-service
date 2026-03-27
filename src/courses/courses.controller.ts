import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Put,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import { CacheInterceptor } from '@nestjs/cache-manager';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
} from '@nestjs/swagger';
import { CreateCourseDto } from './dto/create-course.dto';
import { UpdateCourseDto } from './dto/update-course.dto';
import { QueryCourseDto } from './dto/query-course.dto';
import { CourseService } from './services/course.service';

@ApiTags('Courses')
@Controller('v1/courses')
export class CourseController {
  constructor(private readonly courseService: CourseService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new course' })
  @ApiBody({ type: CreateCourseDto })
  @ApiResponse({
    status: 201,
    description: 'The course has been successfully created.',
  })
  create(@Body() createCourseDto: CreateCourseDto) {
    return this.courseService.createCourse(createCourseDto);
  }

  @Get()
  @ApiOperation({ summary: 'Get all courses with optional batch queries' })
  @ApiResponse({ status: 200, description: 'Return all courses.' })
  @UseInterceptors(CacheInterceptor)
  findAll(@Query() query: QueryCourseDto) {
    return this.courseService.getAllCourses(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a course by id' })
  @ApiParam({ name: 'id', description: 'Course ID' })
  @ApiResponse({ status: 200, description: 'Return the course.' })
  @UseInterceptors(CacheInterceptor)
  findOne(@Param('id') id: string) {
    return this.courseService.getCourseById(id);
  }

  @Get(':id/exams/exists')
  @ApiOperation({ summary: 'Check if a course has exams' })
  @ApiParam({ name: 'id', description: 'Course ID' })
  @ApiResponse({
    status: 200,
    description: 'Boolean indicating if the course has exams.',
  })
  checkHasExams(@Param('id') id: string) {
    return this.courseService.checkCourseHasExams(id);
  }

  @Get(':id/exams')
  @ApiOperation({ summary: 'Get all exams in a course' })
  @ApiParam({ name: 'id', description: 'Course ID' })
  @ApiResponse({
    status: 200,
    description: 'Return exams belonging to the course.',
  })
  @UseInterceptors(CacheInterceptor)
  getExams(@Param('id') id: string) {
    return this.courseService.getExamsByCourse(id);
  }

  @Get(':id/exams/:examId')
  @ApiOperation({ summary: 'Get specific exam details in a course' })
  @ApiParam({ name: 'id', description: 'Course ID' })
  @ApiParam({ name: 'examId', description: 'Exam ID' })
  @ApiResponse({
    status: 200,
    description: 'Return the exam details including questions.',
  })
  @UseInterceptors(CacheInterceptor)
  getExamDetails(@Param('id') id: string, @Param('examId') examId: string) {
    return this.courseService.getExamDetails(id, examId);
  }

  @Get(':id/questions')
  @ApiOperation({ summary: 'Get all questions in a course' })
  @ApiParam({ name: 'id', description: 'Course ID' })
  @ApiResponse({
    status: 200,
    description: 'Return all questions belonging to the course.',
  })
  @UseInterceptors(CacheInterceptor)
  getQuestions(@Param('id') id: string) {
    return this.courseService.getQuestionsByCourse(id);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a course' })
  @ApiParam({ name: 'id', description: 'Course ID' })
  @ApiBody({ type: UpdateCourseDto })
  @ApiResponse({
    status: 200,
    description: 'The course has been successfully updated.',
  })
  update(@Param('id') id: string, @Body() updateCourseDto: UpdateCourseDto) {
    return this.courseService.updateCourse(id, updateCourseDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a course' })
  @ApiParam({ name: 'id', description: 'Course ID' })
  @ApiResponse({
    status: 200,
    description: 'The course has been successfully deleted.',
  })
  remove(@Param('id') id: string) {
    return this.courseService.deleteCourse(id);
  }
}
