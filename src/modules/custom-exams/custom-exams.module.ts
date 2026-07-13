import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  ExamHistoryRepositoryModule,
  ExamScoringService,
} from 'src/modules/exams/public-api';
import { QuestionModule } from 'src/modules/questions/public-api';
import { WrongQuestionsModule } from 'src/modules/wrong-questions/public-api';
import { CustomExamsController } from './custom-exams.controller';
import { CustomExamRepository } from './repositories/custom-exam.repository';
import { CustomExam, CustomExamSchema } from './schemas/custom-exam.schema';
import { CustomExamService } from './services/custom-exam.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CustomExam.name, schema: CustomExamSchema },
    ]),
    ExamHistoryRepositoryModule,
    QuestionModule,
    WrongQuestionsModule,
  ],
  controllers: [CustomExamsController],
  providers: [CustomExamService, CustomExamRepository, ExamScoringService],
})
export class CustomExamsModule {}
