import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Query,
  Put,
  UseInterceptors,
} from '@nestjs/common';
import { EssayService } from './services/essay.service';
import { CreateEssayDto } from './dto/create-essay.dto';
import { UpdateEssayDto } from './dto/update-essay.dto';
import { ExamCategory } from '../exams/schemas/exam.schema';
import { CacheInterceptor } from '@nestjs/cache-manager';

@Controller('essays')
export class EssayController {
  constructor(private readonly essayService: EssayService) {}

  @Post()
  create(@Body() createEssayDto: CreateEssayDto) {
    return this.essayService.createEssay(createEssayDto);
  }

  @Get()
  @UseInterceptors(CacheInterceptor)
  findAll(@Query('category') category?: ExamCategory) {
    if (category) {
      return this.essayService.getEssaysByCategory(category);
    }
    return this.essayService.getAllEssays();
  }

  @Get(':id')
  @UseInterceptors(CacheInterceptor)
  findOne(@Param('id') id: string) {
    return this.essayService.getEssayById(id);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() updateEssayDto: UpdateEssayDto) {
    return this.essayService.updateEssay(id, updateEssayDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.essayService.deleteEssay(id);
  }
}
