import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Question, QuestionSchema } from '../question/schemas/question.schema';
import { CustomExamsController } from './custom-exams.controller';
import { CustomExamRepository } from './repositories/custom-exam.repository';
import { CustomExam, CustomExamSchema } from './schemas/custom-exam.schema';
import { CustomExamService } from './services/custom-exam.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CustomExam.name, schema: CustomExamSchema },
      { name: Question.name, schema: QuestionSchema },
    ]),
  ],
  controllers: [CustomExamsController],
  providers: [CustomExamRepository, CustomExamService],
})
export class CustomExamsModule {}
