export const APPROVAL_CONNECTION_NAME = 'approvalConnection';
export const APPROVAL_PRODUCTION_CONNECTION_NAME =
  'approvalProductionConnection';

export enum ChangeModule {
  QUESTION = 'question',
  EXAM = 'exam',
  DICTIONARY = 'dictionary',
  TOPIC = 'topic',
  LESSON = 'lesson',
  ANNOUNCEMENT = 'announcement',
  BANNER = 'banner',
  VIDEO_AD = 'video_ad',
}

export enum ChangeOperation {
  CREATE = 'CREATE',
  UPDATE = 'UPDATE',
  DELETE = 'DELETE',
}

export enum ChangeBatchType {
  IMPORT_QUESTION = 'import_question',
  IMPORT_DICTIONARY = 'import_dictionary',
}

export enum ImportBatchStatus {
  PENDING_ALL = 'PENDING_ALL',
  PENDING_PARTIAL = 'PENDING_PARTIAL',
  APPLIED_ALL = 'APPLIED_ALL',
  REJECTED_ALL = 'REJECTED_ALL',
  PARTIAL_DONE = 'PARTIAL_DONE',
}

export enum ChangeStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  APPLIED = 'APPLIED',
  FAILED = 'FAILED',
}

export enum ApprovalBulkMode {
  STRICT = 'strict',
  BEST_EFFORT = 'best_effort',
  CONTINUE_ON_ERROR = 'continue_on_error',
}
