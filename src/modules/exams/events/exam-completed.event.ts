import { DomainEvent } from 'src/common/events';

export const EXAM_COMPLETED_EVENT = 'ExamCompleted';

export interface ExamCompletedPayload extends Record<string, unknown> {
  userId: string;
  examId: string;
  historyId: string;
  examType: 'standard' | 'custom';
  score: number;
  correctQuestions: number;
  totalQuestions: number;
  isPassed: boolean;
}

export type ExamCompletedEvent = DomainEvent<ExamCompletedPayload> & {
  type: typeof EXAM_COMPLETED_EVENT;
  aggregateType: 'ExamAttempt';
};
