import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { WrongQuestionsService } from './services/wrong-questions/wrong-questions.service';
import { WrongQuestionsController } from './wrong-questions.controller';
import { WrongQuestion, WrongQuestionSchema } from './schemas/wrong-question.schema';
import { WrongQuestionRepository } from './repositories/wrong-question.repository';
import { QuestionModule } from '../question/question.module';
import { AuthModule } from '../auth/auth.module';
import { ExamHistory, ExamHistorySchema } from '../exams/schemas/exam-history.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WrongQuestion.name, schema: WrongQuestionSchema },
      { name: ExamHistory.name, schema: ExamHistorySchema },
    ]),
    forwardRef(() => QuestionModule),
    AuthModule,
  ],
  controllers: [WrongQuestionsController],
  providers: [WrongQuestionsService, WrongQuestionRepository],
  exports: [WrongQuestionsService],
})
export class WrongQuestionsModule {}
