import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { getModelToken, MongooseModule } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { BulkActionJobStoreService } from '../../common/jobs/bulk-action-job-store.service';
import { StorageModule } from '../../common/storage/storage.module';
import {
  Announcement,
  AnnouncementSchema,
} from '../announcements/schemas/announcement.schema';
import { Banner, BannerSchema } from '../banners/schemas/banner.schema';
import {
  Dictionary,
  DictionaryDocument,
  DictionarySchema,
} from '../dictionaries/schemas/dictionary.schema';
import { DictionaryAnnotationProcessorService } from '../dictionaries/services/dictionary-annotation-processor.service';
import { DictionaryAnnotationService } from '../dictionaries/services/dictionary-annotation.service';
import {
  Essay,
  EssayDocument,
  EssaySchema,
} from '../essays/schemas/essay.schema';
import { Exam, ExamSchema } from '../exams/schemas/exam.schema';
import {
  ExamHistory,
  ExamHistorySchema,
} from '../exams/schemas/exam-history.schema';
import { ExamCompositionRuleService } from '../exams/services/exam-composition-rule.service';
import { Lesson, LessonSchema } from '../lessons/schemas/lesson.schema';
import {
  Question,
  QuestionDocument,
  QuestionSchema,
} from '../questions/schemas/question.schema';
import { QuestionPayloadNormalizerService } from '../questions/services/question-payload-normalizer.service';
import { QuestionAudioCleanupService } from '../questions/services/question-audio-cleanup.service';
import { Topic, TopicSchema } from '../topics/schemas/topic.schema';
import { VideoAd, VideoAdSchema } from '../video-ads/schemas/video-ad.schema';
import { ApprovalController } from './approval.controller';
import {
  APPROVAL_CONNECTION_NAME,
  APPROVAL_PRODUCTION_CONNECTION_NAME,
} from './constants/approval.constants';
import { APPROVAL_PRODUCTION_DICTIONARY_ANNOTATION_SERVICE } from './constants/approval-provider-tokens.constant';
import { ApprovalBatchService } from './core/approval-batch.service';
import { ApprovalModuleRegistryService } from './core/approval-module-registry.service';
import { ApprovalModuleToggleService } from './core/approval-module-toggle.service';
import { ApprovalRequestService } from './core/approval-request.service';
import { ApprovalReviewService } from './core/approval-review.service';
import { ApprovalProductionTargetResolverService } from './core/approval-production-target-resolver.service';
import { ApprovalTargetResolverService } from './core/approval-target-resolver.service';
import { AnnouncementApprovalHandler } from './handlers/announcement-approval.handler';
import { BannerApprovalHandler } from './handlers/banner-approval.handler';
import { DictionaryApprovalHandler } from './handlers/dictionary-approval.handler';
import { ExamApprovalHandler } from './handlers/exam-approval.handler';
import { LessonApprovalHandler } from './handlers/lesson-approval.handler';
import { QuestionApprovalHandler } from './handlers/question-approval.handler';
import { TopicApprovalHandler } from './handlers/topic-approval.handler';
import { VideoAdApprovalHandler } from './handlers/video-ad-approval.handler';
import { ChangeRequestRepository } from './repositories/change-request.repository';
import { ChangeTargetMapRepository } from './repositories/change-target-map.repository';
import { ImportBatchRepository } from './repositories/import-batch.repository';
import {
  ChangeRequest,
  ChangeRequestSchema,
} from './schemas/change-request.schema';
import {
  ChangeTargetMap,
  ChangeTargetMapSchema,
} from './schemas/change-target-map.schema';
import { ImportBatch, ImportBatchSchema } from './schemas/import-batch.schema';

const CONTENT_MODELS = [
  { name: Announcement.name, schema: AnnouncementSchema },
  { name: Banner.name, schema: BannerSchema },
  { name: Dictionary.name, schema: DictionarySchema },
  { name: Essay.name, schema: EssaySchema },
  { name: Exam.name, schema: ExamSchema },
  { name: ExamHistory.name, schema: ExamHistorySchema },
  { name: Lesson.name, schema: LessonSchema },
  { name: Question.name, schema: QuestionSchema },
  { name: Topic.name, schema: TopicSchema },
  { name: VideoAd.name, schema: VideoAdSchema },
];

const buildApprovalConnectionOptions = (configService: ConfigService) => ({
  // Metadata approval nên dùng DB riêng; local có thể fallback runtime khi chưa tách DB.
  uri:
    configService.get<string>('database.approval.uri') ||
    configService.get<string>('database.runtime.uri'),
  dbName: configService.get<string>('database.approval.dbName'),
});

const buildProductionConnectionOptions = (configService: ConfigService) => {
  const productionUri = configService.get<string>('database.production.uri');
  const runtimeUri = configService.get<string>('database.runtime.uri');
  const approvalEnabled = configService.get<boolean>('approval.enabled');
  const isProduction = configService.get<boolean>('app.isProduction');

  if (approvalEnabled && isProduction && !productionUri) {
    throw new Error(
      'PRODUCTION_MONGODB_URI bắt buộc khi bật approval ở production.',
    );
  }

  return {
    // Local/test có thể fallback runtime; production phải cấu hình URI đích rõ ràng.
    uri: productionUri || runtimeUri,
    dbName: configService.get<string>('database.production.dbName'),
  };
};

@Module({
  imports: [
    StorageModule,
    MongooseModule.forRootAsync({
      connectionName: APPROVAL_CONNECTION_NAME,
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: buildApprovalConnectionOptions,
    }),
    MongooseModule.forRootAsync({
      connectionName: APPROVAL_PRODUCTION_CONNECTION_NAME,
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: buildProductionConnectionOptions,
    }),
    MongooseModule.forFeature(
      [
        { name: ChangeRequest.name, schema: ChangeRequestSchema },
        { name: ChangeTargetMap.name, schema: ChangeTargetMapSchema },
        { name: ImportBatch.name, schema: ImportBatchSchema },
      ],
      APPROVAL_CONNECTION_NAME,
    ),
    MongooseModule.forFeature(CONTENT_MODELS),
    MongooseModule.forFeature(
      CONTENT_MODELS,
      APPROVAL_PRODUCTION_CONNECTION_NAME,
    ),
  ],
  controllers: [ApprovalController],
  providers: [
    ApprovalBatchService,
    ApprovalModuleRegistryService,
    ApprovalModuleToggleService,
    ApprovalRequestService,
    ApprovalReviewService,
    ApprovalProductionTargetResolverService,
    ApprovalTargetResolverService,
    BulkActionJobStoreService,
    ChangeRequestRepository,
    ChangeTargetMapRepository,
    DictionaryAnnotationProcessorService,
    DictionaryAnnotationService,
    {
      provide: APPROVAL_PRODUCTION_DICTIONARY_ANNOTATION_SERVICE,
      useFactory: (
        questionModel: Model<QuestionDocument>,
        essayModel: Model<EssayDocument>,
        dictionaryModel: Model<DictionaryDocument>,
        annotationProcessor: DictionaryAnnotationProcessorService,
      ) =>
        new DictionaryAnnotationService(
          questionModel,
          essayModel,
          dictionaryModel,
          annotationProcessor,
        ),
      inject: [
        getModelToken(Question.name, APPROVAL_PRODUCTION_CONNECTION_NAME),
        getModelToken(Essay.name, APPROVAL_PRODUCTION_CONNECTION_NAME),
        getModelToken(Dictionary.name, APPROVAL_PRODUCTION_CONNECTION_NAME),
        DictionaryAnnotationProcessorService,
      ],
    },
    ExamCompositionRuleService,
    ImportBatchRepository,
    QuestionAudioCleanupService,
    QuestionPayloadNormalizerService,
    AnnouncementApprovalHandler,
    BannerApprovalHandler,
    DictionaryApprovalHandler,
    ExamApprovalHandler,
    LessonApprovalHandler,
    QuestionApprovalHandler,
    TopicApprovalHandler,
    VideoAdApprovalHandler,
  ],
  exports: [
    ApprovalBatchService,
    ApprovalModuleRegistryService,
    ApprovalModuleToggleService,
    ApprovalRequestService,
    ApprovalReviewService,
    ApprovalProductionTargetResolverService,
    ApprovalTargetResolverService,
    ChangeTargetMapRepository,
    ChangeRequestRepository,
  ],
})
export class ApprovalModule {}
