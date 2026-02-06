import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ExamService } from './services/exam.service';
import { ExamRepository } from './repositories/exam.repository';
import { Exam, ExamSchema } from './schemas/exam.schema';
import { ExamController } from './exam.controller';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Exam.name, schema: ExamSchema }]),
  ],
  controllers: [ExamController],
  providers: [ExamRepository, ExamService],
  exports: [ExamRepository, ExamService],
})
export class ExamsModule {}
