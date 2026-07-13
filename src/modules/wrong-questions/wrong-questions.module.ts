import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { WrongQuestionsService } from './services/wrong-questions.service';
import { WrongQuestionsController } from './wrong-questions.controller';
import {
  WrongQuestion,
  WrongQuestionSchema,
} from './schemas/wrong-question.schema';
import { WrongQuestionRepository } from './repositories/wrong-question.repository';
import { QuestionModule } from 'src/modules/questions/public-api';
import { AuthModule } from 'src/modules/auth/public-api';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WrongQuestion.name, schema: WrongQuestionSchema },
    ]),
    QuestionModule,
    AuthModule,
  ],
  controllers: [WrongQuestionsController],
  providers: [WrongQuestionsService, WrongQuestionRepository],
  exports: [WrongQuestionsService],
})
export class WrongQuestionsModule {}
