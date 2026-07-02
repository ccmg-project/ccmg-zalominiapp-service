import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BulkActionJobStoreService } from '../../common/jobs/bulk-action-job-store.service';
import { ApprovalModule } from '../approval/approval.module';
import { Question, QuestionSchema } from '../questions/schemas/question.schema';
import { QuestionModule } from '../questions/question.module';
import { WrongQuestionsModule } from '../wrong-questions/wrong-questions.module';
import { ExamController } from './exam.controller';
import { ExamRepository } from './repositories/exam.repository';
import { ExamHistory, ExamHistorySchema } from './schemas/exam-history.schema';
import { Exam, ExamSchema } from './schemas/exam.schema';
import { ExamAdminService } from './services/exam-admin.service';
import { ExamCompositionRuleService } from './services/exam-composition-rule.service';
import { ExamScoringService } from './services/exam-scoring.service';
import { ExamService } from './services/exam.service';
import { RankingModule } from '../ranking/ranking.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Exam.name, schema: ExamSchema },
      { name: ExamHistory.name, schema: ExamHistorySchema },
      { name: Question.name, schema: QuestionSchema },
    ]),
    ApprovalModule,
    QuestionModule,
    WrongQuestionsModule,
    RankingModule,
  ],
  controllers: [ExamController],
  providers: [
    ExamRepository,
    ExamService,
    ExamAdminService,
    ExamCompositionRuleService,
    ExamScoringService,
    BulkActionJobStoreService,
  ],
  exports: [ExamRepository, ExamService, ExamAdminService],
})
export class ExamsModule {}
