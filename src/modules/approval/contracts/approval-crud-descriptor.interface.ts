import { ChangeModule } from '../constants/approval.constants';
import type { ChangeRequestDocument } from '../schemas/change-request.schema';

export interface ApprovalCrudDescriptor<TPayload, TDocument> {
  module: ChangeModule;
  label: string;

  /**
   * Chuẩn hóa payload trước khi validate và ghi dữ liệu.
   */
  normalizePayload(payload: TPayload): Record<string, unknown>;

  /**
   * Tạo snapshot gọn để lưu preview, rollback và kết quả apply.
   */
  buildSnapshot(document: TDocument): Record<string, unknown>;

  validateCreate(payload: Record<string, unknown>): Promise<void>;
  validateUpdate(id: string, payload: Record<string, unknown>): Promise<void>;
  validateDelete(id: string): Promise<void>;

  /**
   * Resolve ID trên DB test trước khi stage UPDATE/DELETE.
   */
  resolveTestTargetId?(
    targetId: string,
    context: {
      category?: string;
      topicId?: string;
      payload: Record<string, unknown>;
    },
  ): Promise<string>;

  createTest(payload: Record<string, unknown>): Promise<TDocument>;
  updateTest(id: string, payload: Record<string, unknown>): Promise<TDocument>;
  deleteTest(id: string): Promise<TDocument>;

  createProduction(payload: Record<string, unknown>): Promise<TDocument>;
  updateProduction(
    id: string,
    payload: Record<string, unknown>,
  ): Promise<TDocument>;
  deleteProduction(id: string): Promise<TDocument>;

  findTestById?(id: string): Promise<TDocument | null>;
  findProductionById?(id: string): Promise<TDocument | null>;
  restoreTest?(
    id: string,
    snapshot: Record<string, unknown>,
  ): Promise<TDocument>;
  recreateTest?(
    id: string,
    snapshot: Record<string, unknown>,
  ): Promise<TDocument>;
  resolveProductionId?(testTargetId: string): Promise<string>;
  /**
   * Resolve production ID đầy đủ cho UPDATE/DELETE khi module cần fallback theo request CREATE hoặc định danh nghiệp vụ.
   */
  resolveProductionTargetId?(input: {
    changeRequest: ChangeRequestDocument;
    targetId: string;
    testTargetId: string;
  }): Promise<string>;
  saveTargetMap?(input: {
    testTargetId: string;
    productionTargetId: string;
    sourceRequestId: string;
  }): Promise<void>;
  removeTargetMap?(productionTargetId: string): Promise<void>;
}
