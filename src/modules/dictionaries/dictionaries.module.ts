import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DictionaryController } from './dictionary.controller';
import { DictionaryService } from './services/dictionary.service';
import { DictionaryRepository } from './repositories/dictionary.repository';
import { Dictionary, DictionarySchema } from './schemas/dictionary.schema';
import { Question, QuestionSchema } from '../question/schemas/question.schema';
import { Essay, EssaySchema } from '../essays/schemas/essay.schema';
import { DictionaryAnnotationService } from './services/dictionary-annotation.service';
import { BulkActionJobStoreService } from '../../common/jobs/bulk-action-job-store.service';
import { DictionaryImportPreviewStoreService } from './services/dictionary-import-preview-store.service';
import { ApprovalModule } from '../approval/approval.module';

@Module({
  imports: [
    ApprovalModule,
    MongooseModule.forFeature([
      { name: Dictionary.name, schema: DictionarySchema },
      { name: Question.name, schema: QuestionSchema },
      { name: Essay.name, schema: EssaySchema },
    ]),
  ],
  controllers: [DictionaryController],
  providers: [
    DictionaryRepository,
    DictionaryService,
    DictionaryAnnotationService,
    DictionaryImportPreviewStoreService,
    BulkActionJobStoreService,
  ],
  exports: [
    DictionaryRepository,
    DictionaryService,
    DictionaryAnnotationService,
  ],
})
export class DictionariesModule {}
