import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Query,
  Put,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { CacheInterceptor } from '@nestjs/cache-manager';
import { SubmitExamDto } from './dto/submit-exam.dto';
import { ExamService } from './services/exam.service';
import { CreateExamDto } from './dto/create-exam.dto';
import { UpdateExamDto } from './dto/update-exam.dto';
import { ExamCategory } from './schemas/exam.schema';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('v1/exams')
export class ExamController {
  constructor(private readonly examService: ExamService) {}

  @Post()
  // @UseGuards(JwtAuthGuard)
  create(@Body() createExamDto: CreateExamDto) {
    return this.examService.create(createExamDto);
  }

  @Get()
  @UseInterceptors(CacheInterceptor)
  findAll(@Query('category') category?: ExamCategory) {
    if (category) {
      return this.examService.findByCategory(category);
    }
    return this.examService.findAll();
  }

  @Get('history')
  @UseGuards(JwtAuthGuard)
  async getHistory(@Req() req) {
    const userId = req.user.sub;
    return this.examService.getMyHistory(userId);
  }

  @Get('statistics')
  @UseGuards(JwtAuthGuard)
  async getStats(@Req() req) {
    return this.examService.getExamStatistics(req.user.sub);
  }

  @Post(':examId/submit')
  @UseGuards(JwtAuthGuard)
  submit(
    @Param('examId') examId: string,
    @Body() submitExamDto: SubmitExamDto,
    @Req() req,
  ) {
    const userId = req.user.sub;
    return this.examService.submitExam(userId, examId, submitExamDto);
  }

  @Get(':id')
  @UseInterceptors(CacheInterceptor)
  findOne(@Param('id') id: string) {
    return this.examService.findOne(id);
  }

  @Get(':id/history')
  @UseGuards(JwtAuthGuard)
  async getExamHistory(@Param('id') id: string, @Req() req) {
    return this.examService.getMyHistoryByExam(req.user.sub, id);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard)
  update(@Param('id') id: string, @Body() updateExamDto: UpdateExamDto) {
    return this.examService.update(id, updateExamDto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  remove(@Param('id') id: string) {
    return this.examService.remove(id);
  }

  @Get('history/:id')
  @UseGuards(JwtAuthGuard)
  async getHistoryDetail(@Param('id') id: string, @Req() req) {
    return await this.examService.getHistoryDetail(id, req.user.sub);
  }
}
