import {
  ChangeBatchType,
  ChangeModule,
  ChangeOperation,
} from '../constants/approval.constants';
import { ChangeRequestDocument } from '../schemas/change-request.schema';

export interface ApprovalActor {
  id: string;
  username: string;
  displayName: string;
  roles: string[];
}

export interface ApprovalPreview {
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  changedFields?: string[];
}

export interface ApprovalStageContext {
  module: ChangeModule;
  operation: ChangeOperation;
  category?: string;
  topicId?: string;
  targetId?: string;
  batchId?: string;
  batchType?: ChangeBatchType | string;
  batchOrder?: number;
  batchStt?: string;
  payload?: Record<string, unknown> | null;
  requester: ApprovalActor;
  metadata?: Record<string, unknown> | null;
}

export interface ApprovalStageResult {
  testTargetId?: string;
  targetLabel?: string;
  summary?: string;
  payload?: Record<string, unknown> | null;
  preview?: ApprovalPreview;
  stagedData?: Record<string, unknown> | null;
}

export interface ApprovalApplyResult {
  id?: string;
  _id?: string;
  [key: string]: unknown;
}

export interface ApprovalRollbackResult {
  [key: string]: unknown;
}

export interface ApprovalHandler {
  module: ChangeModule;

  /**
   * Stage dữ liệu trên môi trường test trước khi lưu request chờ duyệt.
   */
  stage(context: ApprovalStageContext): Promise<ApprovalStageResult>;

  /**
   * Áp dụng request đã được duyệt sang môi trường đích.
   */
  apply(changeRequest: ChangeRequestDocument): Promise<ApprovalApplyResult>;

  /**
   * Hoàn tác dữ liệu test khi request bị từ chối.
   */
  rollback(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalRollbackResult>;
}
