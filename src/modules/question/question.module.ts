import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { QuestionRepository } from './repositories/question.repository';
import { Question, QuestionSchema } from './schemas/question.schema';
import { Exam, ExamSchema } from '../exams/schemas/exam.schema';
import {
  ExamHistory,
  ExamHistorySchema,
} from '../exams/schemas/exam-history.schema';
import { QuestionController } from './question.controller';
import { QuestionAdminController } from './question-admin.controller';
import { QuestionService } from './services/question.service';
import { QuestionAdminService } from './services/question-admin.service';
import { QuestionPayloadNormalizerService } from './services/question-payload-normalizer.service';
import { QuestionTtsNormalizerService } from './services/question-tts-normalizer.service';
import { EverAiTtsProviderService } from './services/ever-ai-tts-provider.service';
import { QuestionVoiceService } from './services/question-voice.service';
import { QuestionSpreadsheetService } from './services/question-spreadsheet.service';
import { QuestionImportPreviewStoreService } from './services/question-import-preview-store.service';
import { QuestionImportExportService } from './services/question-import-export.service';
import { QuestionUsageService } from './services/question-usage.service';
import { BulkActionJobStoreService } from '../../common/jobs/bulk-action-job-store.service';
import { TtsAbbreviationsModule } from '../tts-abbreviations/tts-abbreviations.module';
import { DictionariesModule } from '../dictionaries/dictionaries.module';
import { ApprovalModule } from '../approval/approval.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Question.name, schema: QuestionSchema },
      { name: Exam.name, schema: ExamSchema },
      { name: ExamHistory.name, schema: ExamHistorySchema },
    ]),
    JwtModule.register({}),
    ConfigModule,
    TtsAbbreviationsModule,
    DictionariesModule,
    ApprovalModule,
  ],
  controllers: [QuestionController, QuestionAdminController],
  providers: [
    QuestionRepository,
    QuestionService,
    QuestionAdminService,
    QuestionPayloadNormalizerService,
    QuestionTtsNormalizerService,
    EverAiTtsProviderService,
    QuestionVoiceService,
    QuestionSpreadsheetService,
    QuestionImportPreviewStoreService,
    QuestionImportExportService,
    QuestionUsageService,
    BulkActionJobStoreService,
  ],
  exports: [QuestionRepository, QuestionService],
})
export class QuestionModule {}
