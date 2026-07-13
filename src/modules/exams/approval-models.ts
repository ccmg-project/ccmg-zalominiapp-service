import {
  EXAM_HISTORY_MODEL_NAME,
  EXAM_MODEL_NAME,
} from './interfaces/exam-model.constants';
import { ExamHistorySchema } from './schemas/exam-history.schema';
import { ExamSchema } from './schemas/exam.schema';

export const EXAM_APPROVAL_MODELS = [
  { name: EXAM_MODEL_NAME, schema: ExamSchema },
  { name: EXAM_HISTORY_MODEL_NAME, schema: ExamHistorySchema },
];
