// Keep this barrel side-effect-safe for cross-module event consumers.
// Exporting ExamsModule/services here can pull ApprovalModule during RankingModule boot.
export * from './approval-models';
export * from './events/exam-completed.event';
export * from './exam-history-repository.module';
export * from './exam-repository.module';
export * from './interfaces/exam-history.enums';
export * from './interfaces/exam-model.constants';
export * from './interfaces/exam.enums';
export * from './interfaces/exam-scoring.interface';
export * from './dto/submit-exam.dto';
export * from './repositories/exam-history.repository';
export * from './repositories/exam.repository';
export * from './services/exam-composition-rule.service';
export * from './services/exam-scoring.service';
