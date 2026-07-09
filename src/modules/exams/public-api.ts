// Keep this barrel side-effect-safe for cross-module event consumers.
// Exporting ExamsModule/services here can pull ApprovalModule during RankingModule boot.
export * from './events/exam-completed.event';
export * from './interfaces/exam-scoring.interface';
