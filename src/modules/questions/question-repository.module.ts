import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { QuestionRepository } from './repositories/question.repository';
import { Question, QuestionSchema } from './schemas/question.schema';
import { QuestionPayloadNormalizerService } from './services/question-payload-normalizer.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Question.name, schema: QuestionSchema },
    ]),
  ],
  providers: [QuestionRepository, QuestionPayloadNormalizerService],
  exports: [QuestionRepository],
})
export class QuestionRepositoryModule {}
