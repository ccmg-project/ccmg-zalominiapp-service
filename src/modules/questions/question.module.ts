import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { QuestionRepository } from './repositories/question.repository';
import { Question, QuestionSchema } from './schemas/question.schema';
import { APPROVAL_PRODUCTION_CONNECTION_NAME } from 'src/modules/approval/public-api';
import {
  ExamHistoryRepositoryModule,
  ExamRepositoryModule,
} from 'src/modules/exams/public-api';
import { QuestionController } from './controller/question.controller';
import { QuestionAdminController } from './controller/question-admin.controller';
import { QuestionService } from './services/question.service';
import { QuestionAdminService } from './services/question-admin.service';
import { QuestionAudioCleanupService } from './services/question-audio-cleanup.service';
import { QuestionPayloadNormalizerService } from './services/question-payload-normalizer.service';
import { QuestionTtsNormalizerService } from './services/question-tts-normalizer.service';
import { EverAiTtsProviderService } from './services/ever-ai-tts-provider.service';
import { QuestionVoiceService } from './services/question-voice.service';
import { QuestionSpreadsheetService } from './services/question-spreadsheet.service';
import { QuestionImportPreviewStoreService } from './services/question-import-preview-store.service';
import { QuestionImportExportService } from './services/question-import-export.service';
import { QuestionUsageService } from './services/question-usage.service';
import { BulkActionJobStoreService } from '../../common/jobs/bulk-action-job-store.service';
import { TtsAbbreviationsModule } from 'src/modules/tts-abbreviations/public-api';
import { DictionariesModule } from 'src/modules/dictionaries/public-api';
import { ApprovalModule } from 'src/modules/approval/public-api';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Question.name, schema: QuestionSchema },
    ]),
    MongooseModule.forFeature(
      [{ name: Question.name, schema: QuestionSchema }],
      APPROVAL_PRODUCTION_CONNECTION_NAME,
    ),
    JwtModule.register({}),
    ConfigModule,
    TtsAbbreviationsModule,
    DictionariesModule,
    forwardRef(() => ApprovalModule),
    ExamRepositoryModule,
    ExamHistoryRepositoryModule,
  ],
  controllers: [QuestionController, QuestionAdminController],
  providers: [
    QuestionRepository,
    QuestionService,
    QuestionAdminService,
    QuestionAudioCleanupService,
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
  exports: [
    QuestionRepository,
    QuestionService,
    QuestionAudioCleanupService,
    QuestionPayloadNormalizerService,
  ],
})
export class QuestionModule {}
