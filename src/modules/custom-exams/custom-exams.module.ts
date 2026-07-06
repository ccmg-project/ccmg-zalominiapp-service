import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  ExamHistory,
  ExamHistorySchema,
} from '../exams/schemas/exam-history.schema';
import { ExamScoringService } from '../exams/services/exam-scoring.service';
import { QuestionModule } from '../questions/question.module';
import { Question, QuestionSchema } from '../questions/schemas/question.schema';
import { WrongQuestionsModule } from '../wrong-questions/wrong-questions.module';
import { CustomExamsController } from './custom-exams.controller';
import { CustomExamRepository } from './repositories/custom-exam.repository';
import { CustomExam, CustomExamSchema } from './schemas/custom-exam.schema';
import { CustomExamService } from './services/custom-exam.service';
import { RankingModule } from '../ranking/ranking.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Question.name, schema: QuestionSchema },
      { name: ExamHistory.name, schema: ExamHistorySchema },
      { name: CustomExam.name, schema: CustomExamSchema },
    ]),
    QuestionModule,
    WrongQuestionsModule,
    RankingModule,
  ],
  controllers: [CustomExamsController],
  providers: [CustomExamService, CustomExamRepository, ExamScoringService],
})
export class CustomExamsModule {}
