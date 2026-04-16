import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Patch,
  Query,
  UseInterceptors,
  HttpStatus,
  HttpCode,
  Req,
  UseGuards,
} from '@nestjs/common';
import { CacheInterceptor } from '@nestjs/cache-manager';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CreateCourseRequestDto } from './dto/create-course.request.dto';
import { UpdateCourseRequestDto } from './dto/update-course.request.dto';
import { QueryCourseRequestDto } from './dto/query-course.request.dto';
import { CourseService } from './services/course.service';
import { ApiResponse } from '../common/response/api-response';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@ApiTags('Courses')
@ApiBearerAuth()
@Controller('v1/courses')
// @UseGuards(JwtAuthGuard, PermissionsGuard)
export class CourseController {
  constructor(private readonly courseService: CourseService) {}

  // ── Course Management ───────────────────────────────────────────────────

  @Post()
  @HttpCode(HttpStatus.CREATED)
  // @RequirePermissions(Permission.COURSE_CREATE)
  async create(
    @Req() req: Request,
    @Body() createCourseDto: CreateCourseRequestDto,
  ) {
    const result = await this.courseService.createCourse(createCourseDto);
    return ApiResponse.success(
      result,
      'Tạo khóa học thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(CacheInterceptor)
  // @RequirePermissions(Permission.COURSE_READ)
  async findAll(@Req() req: Request, @Query() query: QueryCourseRequestDto) {
    const result = await this.courseService.getAllCourses(query);
    return ApiResponse.success(
      result,
      'Lấy danh sách khóa học thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(CacheInterceptor)
  // @RequirePermissions(Permission.COURSE_READ)
  async findOne(@Req() req: Request, @Param('id') id: string) {
    const result = await this.courseService.getCourseById(id);
    return ApiResponse.success(
      result,
      'Lấy thông tin khóa học thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  // @RequirePermissions(Permission.COURSE_UPDATE)
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() updateCourseDto: UpdateCourseRequestDto,
  ) {
    const result = await this.courseService.updateCourse(id, updateCourseDto);
    return ApiResponse.success(
      result,
      'Cập nhật khóa học thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  // @RequirePermissions(Permission.COURSE_DELETE)
  async remove(@Req() req: Request, @Param('id') id: string) {
    const result = await this.courseService.deleteCourse(id);
    return ApiResponse.success(
      result,
      'Xóa khóa học thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  // ── Exams & Questions ──────────────────────────────────────────────────

  @Get(':id/exams/exists')
  @HttpCode(HttpStatus.OK)
  // @RequirePermissions(Permission.COURSE_READ)
  async checkHasExams(@Req() req: Request, @Param('id') id: string) {
    const result = await this.courseService.checkCourseHasExams(id);
    const message = result
      ? 'Khóa học có bài thi'
      : 'Khóa học không có bài thi';
    return ApiResponse.success(result, message, HttpStatus.OK, req.url);
  }

  @Get(':id/exams')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(CacheInterceptor)
  // @RequirePermissions(Permission.COURSE_READ)
  async getExams(@Req() req: Request, @Param('id') id: string) {
    const result = await this.courseService.getExamsByCourse(id);
    return ApiResponse.success(
      result,
      'Lấy danh sách bài thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get(':id/exams/:examId')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(CacheInterceptor)
  // @RequirePermissions(Permission.COURSE_READ)
  async getExamDetails(
    @Req() req: Request,
    @Param('id') id: string,
    @Param('examId') examId: string,
  ) {
    const result = await this.courseService.getExamDetails(id, examId);
    return ApiResponse.success(
      result,
      'Lấy chi tiết bài thi thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Get(':id/questions')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(CacheInterceptor)
  // @RequirePermissions(Permission.COURSE_READ)
  async getQuestions(@Req() req: Request, @Param('id') id: string) {
    const result = await this.courseService.getQuestionsByCourse(id);
    return ApiResponse.success(
      result,
      'Lấy danh sách câu hỏi thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
