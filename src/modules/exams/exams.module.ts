import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BulkActionJobStoreService } from '../../common/jobs/bulk-action-job-store.service';
import { ApprovalModule } from 'src/modules/approval/public-api';
import { QuestionModule } from 'src/modules/questions/public-api';
import { WrongQuestionsModule } from 'src/modules/wrong-questions/public-api';
import { ExamRepositoryModule } from './exam-repository.module';
import { ExamController } from './exam.controller';
import { ExamHistory, ExamHistorySchema } from './schemas/exam-history.schema';
import { Exam, ExamSchema } from './schemas/exam.schema';
import { ExamAdminService } from './services/exam-admin.service';
import { ExamCompositionRuleService } from './services/exam-composition-rule.service';
import { ExamScoringService } from './services/exam-scoring.service';
import { ExamService } from './services/exam.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Exam.name, schema: ExamSchema },
      { name: ExamHistory.name, schema: ExamHistorySchema },
    ]),
    forwardRef(() => ApprovalModule),
    QuestionModule,
    WrongQuestionsModule,
    ExamRepositoryModule,
  ],
  controllers: [ExamController],
  providers: [
    ExamService,
    ExamAdminService,
    ExamCompositionRuleService,
    ExamScoringService,
    BulkActionJobStoreService,
  ],
  exports: [ExamRepositoryModule, ExamService, ExamAdminService],
})
export class ExamsModule {}
