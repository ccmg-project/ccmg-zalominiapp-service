import { forwardRef, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { getModelToken, MongooseModule } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { BulkActionJobStoreService } from '../../common/jobs/bulk-action-job-store.service';
import { StorageModule } from '../../common/storage/storage.module';
import { ANNOUNCEMENT_APPROVAL_MODELS } from 'src/modules/announcements/public-api';
import { BANNER_APPROVAL_MODELS } from 'src/modules/banners/public-api';
import {
  DICTIONARY_APPROVAL_MODELS,
  DICTIONARY_MODEL_NAME,
  DictionaryAnnotationProcessorService,
  DictionaryAnnotationService,
} from 'src/modules/dictionaries/public-api';
import {
  ESSAY_APPROVAL_MODELS,
  ESSAY_MODEL_NAME,
  EssayRepository,
  EssayRepositoryModule,
} from 'src/modules/essays/public-api';
import {
  EXAM_APPROVAL_MODELS,
  ExamCompositionRuleService,
  ExamHistoryRepositoryModule,
} from 'src/modules/exams/public-api';
import { LESSON_APPROVAL_MODELS } from 'src/modules/lessons/public-api';
import {
  QUESTION_APPROVAL_MODELS,
  QUESTION_MODEL_NAME,
  QuestionModule,
  QuestionRepository,
  QuestionRepositoryModule,
} from 'src/modules/questions/public-api';
import { TOPIC_APPROVAL_MODELS } from 'src/modules/topics/public-api';
import { VIDEO_AD_APPROVAL_MODELS } from 'src/modules/video-ads/public-api';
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
  ...ANNOUNCEMENT_APPROVAL_MODELS,
  ...BANNER_APPROVAL_MODELS,
  ...DICTIONARY_APPROVAL_MODELS,
  ...ESSAY_APPROVAL_MODELS,
  ...EXAM_APPROVAL_MODELS,
  ...LESSON_APPROVAL_MODELS,
  ...QUESTION_APPROVAL_MODELS,
  ...TOPIC_APPROVAL_MODELS,
  ...VIDEO_AD_APPROVAL_MODELS,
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
    forwardRef(() => QuestionModule),
    forwardRef(() => QuestionRepositoryModule),
    forwardRef(() => EssayRepositoryModule),
    forwardRef(() => ExamHistoryRepositoryModule),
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
        questionModel: Model<any>,
        essayModel: Model<any>,
        dictionaryModel: Model<any>,
        annotationProcessor: DictionaryAnnotationProcessorService,
      ) =>
        new DictionaryAnnotationService(
          new QuestionRepository(questionModel, undefined as never),
          new EssayRepository(essayModel),
          dictionaryModel,
          annotationProcessor,
        ),
      inject: [
        getModelToken(QUESTION_MODEL_NAME, APPROVAL_PRODUCTION_CONNECTION_NAME),
        getModelToken(ESSAY_MODEL_NAME, APPROVAL_PRODUCTION_CONNECTION_NAME),
        getModelToken(
          DICTIONARY_MODEL_NAME,
          APPROVAL_PRODUCTION_CONNECTION_NAME,
        ),
        DictionaryAnnotationProcessorService,
      ],
    },
    ExamCompositionRuleService,
    ImportBatchRepository,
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
