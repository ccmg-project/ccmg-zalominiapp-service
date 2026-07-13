import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DictionaryController } from './dictionary.controller';
import { DictionaryService } from './services/dictionary.service';
import { DictionaryRepository } from './repositories/dictionary.repository';
import { Dictionary, DictionarySchema } from './schemas/dictionary.schema';
import { DictionaryAnnotationService } from './services/dictionary-annotation.service';
import { DictionaryAnnotationProcessorService } from './services/dictionary-annotation-processor.service';
import { BulkActionJobStoreService } from '../../common/jobs/bulk-action-job-store.service';
import { DictionaryImportPreviewStoreService } from './services/dictionary-import-preview-store.service';
import { DictionaryImportParserService } from './services/dictionary-import-parser.service';
import { ApprovalModule } from 'src/modules/approval/public-api';
import { QuestionRepositoryModule } from 'src/modules/questions/public-api';
import { EssayRepositoryModule } from 'src/modules/essays/public-api';

@Module({
  imports: [
    forwardRef(() => ApprovalModule),
    forwardRef(() => QuestionRepositoryModule),
    forwardRef(() => EssayRepositoryModule),
    MongooseModule.forFeature([
      { name: Dictionary.name, schema: DictionarySchema },
    ]),
  ],
  controllers: [DictionaryController],
  providers: [
    DictionaryRepository,
    DictionaryService,
    DictionaryAnnotationService,
    DictionaryAnnotationProcessorService,
    DictionaryImportPreviewStoreService,
    DictionaryImportParserService,
    BulkActionJobStoreService,
  ],
  exports: [
    DictionaryRepository,
    DictionaryService,
    DictionaryAnnotationService,
  ],
})
export class DictionariesModule {}
