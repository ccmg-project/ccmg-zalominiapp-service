export const QUESTION_BULK_JOB_MODULE = 'questions';

export const QUESTION_BULK_ACTIONS = {
  UPDATE_TOPIC: 'bulk_update_topic_number',
  UPDATE_STATUS: 'bulk_update_status',
  DELETE: 'bulk_delete_question',
} as const;

export const QUESTION_USAGE_JOB_MODULE = 'question_usage';

export const QUESTION_EXAM_HISTORY_SYNC_ACTION = 'sync_exam_history_snapshot';

export type QuestionBulkAction =
  (typeof QUESTION_BULK_ACTIONS)[keyof typeof QUESTION_BULK_ACTIONS];
