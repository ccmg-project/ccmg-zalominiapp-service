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
} from '@nestjs/common';
import { SubmitExamDto } from './dto/submit-exam.dto';
import { ExamService } from './services/exam.service';
import { CreateExamDto } from './dto/create-exam.dto';
import { UpdateExamDto } from './dto/update-exam.dto';
import { ExamCategory } from './schemas/exam.schema';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('exams')
export class ExamController {
  constructor(private readonly examService: ExamService) { }

  @Post()
  create(@Body() createExamDto: CreateExamDto) {
    return this.examService.create(createExamDto);
  }

  @Get()
  findAll(@Query('category') category?: ExamCategory) {
    if (category) {
      return this.examService.findByCategory(category);
    }
    return this.examService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.examService.findOne(id);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() updateExamDto: UpdateExamDto) {
    return this.examService.update(id, updateExamDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.examService.remove(id);
  }

  @Post('submit')
  @UseGuards(JwtAuthGuard)
  submit(@Body() submitExamDto: SubmitExamDto, @Req() req: any) {
    const userId = req.user.sub;
    return this.examService.submitExam(userId, submitExamDto);
  }
}
