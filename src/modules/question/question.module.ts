import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { QuestionRepository } from './repositories/question.repository';
import { Question, QuestionSchema } from './schemas/question.schema';
import { Exam, ExamSchema } from '../exams/schemas/exam.schema';
import { QuestionController } from './question.controller';
import { QuestionAdminController } from './question-admin.controller';
import { QuestionService } from './services/question.service';
import { QuestionAdminService } from './services/question-admin.service';
import { QuestionPayloadNormalizerService } from './services/question-payload-normalizer.service';
import { BulkActionJobStoreService } from '../../common/jobs/bulk-action-job-store.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Question.name, schema: QuestionSchema },
      { name: Exam.name, schema: ExamSchema },
    ]),
    JwtModule.register({}),
    ConfigModule,
  ],
  controllers: [QuestionController, QuestionAdminController],
  providers: [
    QuestionRepository,
    QuestionService,
    QuestionAdminService,
    QuestionPayloadNormalizerService,
    BulkActionJobStoreService,
  ],
  exports: [QuestionRepository, QuestionService],
})
export class QuestionModule {}
