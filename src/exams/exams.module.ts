import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ExamService } from './services/exam.service';
import { ExamRepository } from './repositories/exam.repository';
import { Exam, ExamSchema } from './schemas/exam.schema';
import { ExamController } from './exam.controller';
import { ExamHistory, ExamHistorySchema } from './schemas/exam-history.schema';
import { Question, QuestionSchema } from '../question/schemas/question.schema';
// import { AuthModule } from '../auth/auth.module';
import { WrongQuestionsModule } from '../wrong-questions/wrong-questions.module';
import { QuestionModule } from '../question/question.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Exam.name, schema: ExamSchema },
      { name: ExamHistory.name, schema: ExamHistorySchema },
      { name: Question.name, schema: QuestionSchema },
    ]),
    QuestionModule,
    WrongQuestionsModule,
  ],
  controllers: [ExamController],
  providers: [ExamRepository, ExamService],
  exports: [ExamRepository, ExamService],
})
export class ExamsModule {}
