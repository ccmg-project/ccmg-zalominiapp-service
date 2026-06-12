import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ChangeOperation } from '../constants/approval.constants';
import { ApprovalCrudDescriptor } from '../contracts/approval-crud-descriptor.interface';
import {
  ApprovalHandler,
  ApprovalStageContext,
} from '../contracts/approval-handler.interface';
import { ChangeRequestDocument } from '../schemas/change-request.schema';

export abstract class GenericCrudApprovalHandler<
  TPayload extends Record<string, unknown>,
  TDocument,
> implements ApprovalHandler {
  readonly module;

  protected constructor(
    protected readonly descriptor: ApprovalCrudDescriptor<TPayload, TDocument>,
  ) {
    this.module = descriptor.module;
  }

  /**
   * Stage CRUD chuẩn cho module đơn giản: create, update, delete trên DB test.
   */
  async stage(context: ApprovalStageContext) {
    if (context.operation === ChangeOperation.CREATE) {
      const payload = this.descriptor.normalizePayload(
        (context.payload || {}) as TPayload,
      );
      await this.descriptor.validateCreate(payload);
      const created = await this.descriptor.createTest(payload);
      const after = this.descriptor.buildSnapshot(created);

      return {
        testTargetId: String(after.id || after._id || ''),
        targetLabel: this.buildTargetLabel(after),
        summary: `Tạo ${this.descriptor.label}`,
        preview: { before: null, after, changedFields: Object.keys(payload) },
        payload,
        stagedData: after,
      };
    }

    if (context.operation === ChangeOperation.UPDATE) {
      const requestedTargetId = this.requireTargetId(context.targetId);
      const payload = this.descriptor.normalizePayload(
        (context.payload || {}) as TPayload,
      );
      const targetId = await this.resolveTestTargetId(
        requestedTargetId,
        context,
        payload,
      );
      const before = await this.getBeforeSnapshot(targetId);
      await this.descriptor.validateUpdate(targetId, payload);
      const updated = await this.descriptor.updateTest(targetId, payload);
      const after = this.descriptor.buildSnapshot(updated);

      return {
        testTargetId: targetId,
        targetLabel: this.buildTargetLabel(after),
        summary: `Cập nhật ${this.descriptor.label}`,
        preview: { before, after, changedFields: Object.keys(payload) },
        payload,
        stagedData: after,
      };
    }

    if (context.operation === ChangeOperation.DELETE) {
      const requestedTargetId = this.requireTargetId(context.targetId);
      const targetId = await this.resolveTestTargetId(
        requestedTargetId,
        context,
        {},
      );
      await this.descriptor.validateDelete(targetId);
      const deleted = await this.descriptor.deleteTest(targetId);
      const before = this.descriptor.buildSnapshot(deleted);

      return {
        testTargetId: targetId,
        targetLabel: this.buildTargetLabel(before),
        summary: `Xóa ${this.descriptor.label}`,
        preview: { before, after: null, changedFields: ['deleted'] },
        payload: { deleted: true },
        stagedData: { id: targetId },
      };
    }

    throw new BadRequestException('Loại thao tác approval không được hỗ trợ.');
  }

  /**
   * Apply CRUD chuẩn sang production và ghi target map khi module cung cấp resolver.
   */
  async apply(changeRequest: ChangeRequestDocument) {
    if (changeRequest.operation === ChangeOperation.CREATE) {
      const payload = this.descriptor.normalizePayload(
        (changeRequest.preview?.after ||
          changeRequest.payload ||
          {}) as TPayload,
      );
      const created = await this.descriptor.createProduction(payload);
      const snapshot = this.descriptor.buildSnapshot(created);
      await this.saveTargetMapIfPossible(changeRequest, snapshot);
      return snapshot;
    }

    if (changeRequest.operation === ChangeOperation.UPDATE) {
      const productionId = await this.resolveProductionId(changeRequest);
      const payload = this.descriptor.normalizePayload(
        (changeRequest.payload || {}) as TPayload,
      );
      const updated = await this.descriptor.updateProduction(
        productionId,
        payload,
      );
      const snapshot = this.descriptor.buildSnapshot(updated);
      await this.saveTargetMapIfPossible(changeRequest, snapshot);
      return snapshot;
    }

    if (changeRequest.operation === ChangeOperation.DELETE) {
      const productionId = await this.resolveProductionId(changeRequest);
      const deleted = await this.descriptor.deleteProduction(productionId);
      if (this.descriptor.removeTargetMap) {
        await this.descriptor.removeTargetMap(productionId);
      }
      return this.descriptor.buildSnapshot(deleted);
    }

    throw new BadRequestException('Loại thao tác approval không được hỗ trợ.');
  }

  /**
   * Rollback dữ liệu test theo snapshot để môi trường test không bị lệch khi request bị từ chối.
   */
  async rollback(changeRequest: ChangeRequestDocument) {
    const testTargetId = String(changeRequest.staging?.testTargetId || '');
    if (!testTargetId) {
      return { skipped: true, reason: 'missing_test_target' };
    }

    if (changeRequest.operation === ChangeOperation.CREATE) {
      const deleted = await this.descriptor.deleteTest(testTargetId);
      return this.descriptor.buildSnapshot(deleted);
    }

    if (changeRequest.operation === ChangeOperation.UPDATE) {
      const before = this.getRollbackSnapshot(changeRequest);
      const restored = this.descriptor.restoreTest
        ? await this.descriptor.restoreTest(testTargetId, before)
        : await this.descriptor.updateTest(
            testTargetId,
            this.toRollbackPayload(before),
          );

      return this.descriptor.buildSnapshot(restored);
    }

    if (changeRequest.operation === ChangeOperation.DELETE) {
      const before = this.getRollbackSnapshot(changeRequest);
      const restored = this.descriptor.recreateTest
        ? await this.descriptor.recreateTest(testTargetId, before)
        : await this.descriptor.createTest({
            ...this.toRollbackPayload(before),
            _id: testTargetId,
          });

      return this.descriptor.buildSnapshot(restored);
    }

    return { skipped: true, reason: 'unsupported_operation' };
  }

  /**
   * Lấy snapshot trước thay đổi để phục hồi UPDATE/DELETE một cách nhất quán.
   */
  private getRollbackSnapshot(
    changeRequest: ChangeRequestDocument,
  ): Record<string, unknown> {
    const before = changeRequest.preview?.before;
    if (!before || typeof before !== 'object') {
      throw new BadRequestException('Thiếu snapshot rollback.');
    }

    return before as Record<string, unknown>;
  }

  /**
   * Loại bỏ metadata của MongoDB trước khi ghi lại dữ liệu rollback.
   */
  private toRollbackPayload(
    snapshot: Record<string, unknown>,
  ): Record<string, unknown> {
    const { id, _id, createdAt, updatedAt, __v, ...payload } = snapshot;
    void id;
    void _id;
    void createdAt;
    void updatedAt;
    void __v;

    return payload;
  }

  private async getBeforeSnapshot(
    targetId: string,
  ): Promise<Record<string, unknown> | null> {
    if (!this.descriptor.findTestById) return null;

    const document = await this.descriptor.findTestById(targetId);
    return document ? this.descriptor.buildSnapshot(document) : null;
  }

  /**
   * Cho phép từng module resolve ID test từ ID production hoặc target map trước khi stage.
   */
  private async resolveTestTargetId(
    targetId: string,
    context: ApprovalStageContext,
    payload: Record<string, unknown>,
  ): Promise<string> {
    if (!this.descriptor.resolveTestTargetId) return targetId;

    const resolvedTargetId = await this.descriptor.resolveTestTargetId(
      targetId,
      {
        category: context.category,
        topicId: context.topicId,
        payload,
      },
    );
    return this.requireTargetId(resolvedTargetId || targetId);
  }

  private async resolveProductionId(
    changeRequest: ChangeRequestDocument,
  ): Promise<string> {
    const testTargetId = String(changeRequest.staging?.testTargetId || '');
    const targetId = String(changeRequest.targetId || '');
    if (this.descriptor.resolveProductionTargetId) {
      return this.descriptor.resolveProductionTargetId({
        changeRequest,
        targetId,
        testTargetId,
      });
    }

    if (testTargetId && this.descriptor.resolveProductionId) {
      const productionId =
        await this.descriptor.resolveProductionId(testTargetId);
      if (productionId) return productionId;
    }

    const fallbackId = this.requireTargetId(targetId || testTargetId);
    if (!this.descriptor.findProductionById) return fallbackId;

    const existing = await this.descriptor.findProductionById(fallbackId);
    if (existing) return fallbackId;

    throw new NotFoundException(
      `Không tìm thấy ${this.descriptor.label} production tương ứng.`,
    );
  }

  private async saveTargetMapIfPossible(
    changeRequest: ChangeRequestDocument,
    snapshot: Record<string, unknown>,
  ) {
    if (!this.descriptor.saveTargetMap) return;

    const testTargetId = String(changeRequest.staging?.testTargetId || '');
    const productionTargetId = String(snapshot.id || snapshot._id || '');
    if (!testTargetId || !productionTargetId) return;

    await this.descriptor.saveTargetMap({
      testTargetId,
      productionTargetId,
      sourceRequestId: changeRequest.requestId,
    });
  }

  private buildTargetLabel(snapshot: Record<string, unknown>): string {
    return String(
      snapshot.title ||
        snapshot.name ||
        snapshot.topicName ||
        snapshot.lessonName ||
        snapshot.id ||
        '',
    );
  }

  private requireTargetId(value?: string): string {
    const targetId = String(value || '').trim();
    if (!targetId) {
      throw new BadRequestException('Thiếu targetId cho thao tác approval.');
    }

    return targetId;
  }
}
