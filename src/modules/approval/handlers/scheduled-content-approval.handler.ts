import {
  BadRequestException,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { Model, Types } from 'mongoose';
import {
  ChangeModule,
  ChangeOperation,
} from '../constants/approval.constants';
import {
  ApprovalApplyResult,
  ApprovalHandler,
  ApprovalRollbackResult,
  ApprovalStageContext,
  ApprovalStageResult,
} from '../contracts/approval-handler.interface';
import { ApprovalModuleRegistryService } from '../core/approval-module-registry.service';
import { ApprovalProductionTargetResolverService } from '../core/approval-production-target-resolver.service';
import { ApprovalTargetResolverService } from '../core/approval-target-resolver.service';
import { ChangeTargetMapRepository } from '../repositories/change-target-map.repository';
import { ChangeRequestDocument } from '../schemas/change-request.schema';

type AnyDocument = {
  _id?: unknown;
  createdAt?: Date;
  updatedAt?: Date;
  toObject?: (options?: Record<string, unknown>) => Record<string, unknown>;
  [key: string]: unknown;
};

interface ScheduledContentFieldConfig {
  name: string;
  requiredOnCreate?: boolean;
  normalize?: 'text' | 'requiredText' | 'date' | 'order' | 'enum';
  enumValues?: string[];
  defaultValue?: unknown | (() => unknown);
}

export interface ScheduledContentApprovalConfig {
  module: ChangeModule;
  label: string;
  titleField: string;
  fields: ScheduledContentFieldConfig[];
  orderDirection: 'asc' | 'desc';
}

export abstract class ScheduledContentApprovalHandler
  implements ApprovalHandler, OnApplicationBootstrap
{
  readonly module: ChangeModule;

  protected constructor(
    private readonly config: ScheduledContentApprovalConfig,
    private readonly testModel: Model<AnyDocument>,
    private readonly productionModel: Model<AnyDocument>,
    private readonly targetMapRepository: ChangeTargetMapRepository,
    private readonly targetResolver: ApprovalTargetResolverService,
    private readonly productionTargetResolver: ApprovalProductionTargetResolverService,
    private readonly registry: ApprovalModuleRegistryService,
  ) {
    this.module = config.module;
  }

  /**
   * Đăng ký handler vào approval core khi module đã khởi tạo đầy đủ dependency.
   */
  onApplicationBootstrap(): void {
    this.registry.register(this);
  }

  /**
   * Ghi thay đổi lên DB test trước, sau đó trả preview để tạo request chờ duyệt.
   */
  async stage(context: ApprovalStageContext): Promise<ApprovalStageResult> {
    if (context.operation === ChangeOperation.CREATE) {
      const payload = await this.normalizeCreatePayload(context.payload);
      await this.ensureUniqueTitle(this.testModel, payload);
      const created = await this.createDocument(this.testModel, payload);
      const after = this.buildSnapshot(created);

      return this.buildStageResult({
        operation: context.operation,
        targetId: String(after.id || after._id || ''),
        before: null,
        after,
        payload,
      });
    }

    if (context.operation === ChangeOperation.UPDATE) {
      const requestedTargetId = this.requireObjectId(context.targetId);
      const resolvePayload = this.normalizePayload(context.payload, false);
      const targetId = await this.resolveTestTargetId(
        requestedTargetId,
        resolvePayload,
      );
      const current = await this.findDocumentOrThrow(this.testModel, targetId);
      const before = this.buildSnapshot(current);
      const payload = await this.normalizeUpdatePayload(
        context.payload,
        current,
      );
      await this.ensureUniqueTitle(this.testModel, payload, targetId);
      const updated = await this.updateDocument(
        this.testModel,
        targetId,
        payload,
      );
      const after = this.buildSnapshot(updated);

      return this.buildStageResult({
        operation: context.operation,
        targetId,
        before,
        after,
        payload,
      });
    }

    if (context.operation === ChangeOperation.DELETE) {
      const requestedTargetId = this.requireObjectId(context.targetId);
      const targetId = await this.resolveTestTargetId(requestedTargetId, {});
      const deleted = await this.deleteDocument(this.testModel, targetId);
      const before = this.buildSnapshot(deleted);
      await this.normalizeOrders(this.testModel);

      return this.buildStageResult({
        operation: context.operation,
        targetId,
        before,
        after: null,
        payload: { deleted: true },
      });
    }

    throw new BadRequestException('Loại thao tác approval không được hỗ trợ.');
  }

  /**
   * Áp dụng thay đổi đã duyệt sang production bằng đúng payload đã stage.
   */
  async apply(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalApplyResult> {
    if (changeRequest.operation === ChangeOperation.CREATE) {
      const payload = await this.normalizeCreatePayload(changeRequest.payload);
      const created = await this.createDocument(this.productionModel, payload);
      await this.saveTargetMap(changeRequest, created);
      return this.buildSnapshot(created);
    }

    if (changeRequest.operation === ChangeOperation.UPDATE) {
      const productionId = await this.resolveProductionId(changeRequest);
      const current = await this.findDocumentOrThrow(
        this.productionModel,
        productionId,
      );
      const before = this.buildSnapshot(current);
      const payload = await this.normalizeUpdatePayload(
        changeRequest.payload,
        current,
      );
      await this.ensureUniqueTitle(this.productionModel, payload, productionId);
      const updated = await this.updateDocument(
        this.productionModel,
        productionId,
        payload,
      );
      await this.saveTargetMap(changeRequest, updated);
      const snapshot = this.buildSnapshot(updated);
      await this.cleanupReplacedProductionAssetUrls(before, snapshot);
      return snapshot;
    }

    if (changeRequest.operation === ChangeOperation.DELETE) {
      const productionId = await this.resolveProductionId(changeRequest);
      const deleted = await this.deleteDocument(
        this.productionModel,
        productionId,
      );
      await this.targetMapRepository.removeByProductionId(
        this.module,
        productionId,
      );
      await this.normalizeOrders(this.productionModel);
      const snapshot = this.buildSnapshot(deleted);
      await this.cleanupRemovedProductionAssetUrls(snapshot);
      return snapshot;
    }

    throw new BadRequestException('Loại thao tác approval không được hỗ trợ.');
  }

  /**
   * Rollback dữ liệu test khi request bị từ chối để môi trường test không bị lệch.
   */
  async rollback(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalRollbackResult> {
    const testTargetId = String(changeRequest.staging?.testTargetId || '');
    if (!testTargetId) {
      return { skipped: true, reason: 'missing_test_target' };
    }

    if (changeRequest.operation === ChangeOperation.CREATE) {
      const deleted = await this.deleteDocument(this.testModel, testTargetId);
      await this.cleanupChangedAssetUrls(null, changeRequest.preview?.after);
      await this.normalizeOrders(this.testModel);
      return this.buildSnapshot(deleted);
    }

    if (changeRequest.operation === ChangeOperation.UPDATE) {
      const restored = await this.restoreDocumentFromSnapshot(
        testTargetId,
        changeRequest.preview?.before,
      );
      await this.cleanupChangedAssetUrls(
        changeRequest.preview?.before,
        changeRequest.preview?.after,
      );
      await this.normalizeOrders(this.testModel);
      return this.buildSnapshot(restored);
    }

    if (changeRequest.operation === ChangeOperation.DELETE) {
      const restored = await this.recreateDocumentFromSnapshot(
        testTargetId,
        changeRequest.preview?.before,
      );
      await this.normalizeOrders(this.testModel);
      return this.buildSnapshot(restored);
    }

    return { skipped: true, reason: 'unsupported_operation' };
  }

  private async normalizeCreatePayload(
    rawPayload?: Record<string, unknown> | null,
  ): Promise<Record<string, unknown>> {
    const payload = this.normalizePayload(rawPayload, true);
    const lastOrder = await this.findLastOrder(this.testModel);

    for (const field of this.config.fields) {
      if (
        payload[field.name] === undefined &&
        field.defaultValue !== undefined
      ) {
        payload[field.name] =
          typeof field.defaultValue === 'function'
            ? field.defaultValue()
            : field.defaultValue;
      }
    }

    if (payload.order === undefined) {
      payload.order = lastOrder + 1;
    }

    this.ensureDateRangeValid(payload.startDate, payload.endDate);
    return payload;
  }

  private async normalizeUpdatePayload(
    rawPayload: Record<string, unknown> | null | undefined,
    current: AnyDocument,
  ): Promise<Record<string, unknown>> {
    const payload = this.normalizePayload(rawPayload, false);
    if (Object.keys(payload).length === 0) {
      throw new BadRequestException(
        `Không có dữ liệu ${this.config.label} cần cập nhật.`,
      );
    }

    const nextStartDate = payload.startDate ?? current.startDate ?? null;
    const nextEndDate = payload.endDate ?? current.endDate ?? null;
    this.ensureDateRangeValid(nextStartDate, nextEndDate);

    if (
      Object.prototype.hasOwnProperty.call(payload, 'startDate') &&
      this.isDifferentDate(current.startDate, payload.startDate)
    ) {
      payload.autoStartExecutedAt = null;
    }
    if (
      Object.prototype.hasOwnProperty.call(payload, 'endDate') &&
      this.isDifferentDate(current.endDate, payload.endDate)
    ) {
      payload.autoEndExecutedAt = null;
    }

    return payload;
  }

  private normalizePayload(
    rawPayload: Record<string, unknown> | null | undefined,
    isCreate: boolean,
  ): Record<string, unknown> {
    const source =
      rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const payload: Record<string, unknown> = {};

    for (const field of this.config.fields) {
      const hasValue = Object.prototype.hasOwnProperty.call(source, field.name);
      if (!hasValue && field.requiredOnCreate && isCreate) {
        throw new BadRequestException(
          `Thiếu ${field.name} của ${this.config.label}.`,
        );
      }
      if (!hasValue) continue;

      payload[field.name] = this.normalizeField(field, source[field.name]);
    }

    return payload;
  }

  private normalizeField(
    field: ScheduledContentFieldConfig,
    value: unknown,
  ): unknown {
    if (field.normalize === 'requiredText') {
      const text = this.normalizeText(value);
      if (!text) {
        throw new BadRequestException(
          `${field.name} của ${this.config.label} không được để trống.`,
        );
      }
      return text;
    }

    if (field.normalize === 'text') return this.normalizeText(value);
    if (field.normalize === 'date') return this.normalizeDate(value);
    if (field.normalize === 'order') return this.normalizeOrder(value);
    if (field.normalize === 'enum') {
      const normalizedValue = String(value || '').trim();
      if (!field.enumValues?.includes(normalizedValue)) {
        throw new BadRequestException(
          `${field.name} của ${this.config.label} không hợp lệ.`,
        );
      }
      return normalizedValue;
    }

    return value;
  }

  private async createDocument(
    model: Model<AnyDocument>,
    payload: Record<string, unknown>,
  ): Promise<AnyDocument> {
    const created = await model.create(payload);
    await this.normalizeOrders(model);
    return this.findDocumentOrThrow(model, String(created._id));
  }

  private async updateDocument(
    model: Model<AnyDocument>,
    id: string,
    payload: Record<string, unknown>,
  ): Promise<AnyDocument> {
    const updated = await model
      .findByIdAndUpdate(id, payload, { new: true })
      .exec();
    if (!updated) {
      throw new NotFoundException(`Không tìm thấy ${this.config.label}.`);
    }

    await this.normalizeOrders(model);
    return this.findDocumentOrThrow(model, id);
  }

  private async deleteDocument(
    model: Model<AnyDocument>,
    id: string,
  ): Promise<AnyDocument> {
    const deleted = await model.findByIdAndDelete(id).exec();
    if (!deleted) {
      throw new NotFoundException(`Không tìm thấy ${this.config.label}.`);
    }
    return deleted;
  }

  private async restoreDocumentFromSnapshot(
    id: string,
    snapshot?: Record<string, unknown> | null,
  ): Promise<AnyDocument> {
    const restoreData = this.extractPersistedFields(snapshot);
    const restored = await this.testModel
      .findByIdAndUpdate(id, restoreData, { new: true })
      .exec();
    if (!restored) {
      throw new NotFoundException(`Không tìm thấy ${this.config.label}.`);
    }
    return restored;
  }

  private async recreateDocumentFromSnapshot(
    id: string,
    snapshot?: Record<string, unknown> | null,
  ): Promise<AnyDocument> {
    const restoreData = this.extractPersistedFields(snapshot);
    const existing = await this.testModel.findById(id).exec();
    if (existing) return existing;

    const created = await this.testModel.create({
      ...restoreData,
      _id: new Types.ObjectId(id),
    });
    return created;
  }

  private extractPersistedFields(
    snapshot?: Record<string, unknown> | null,
  ): Record<string, unknown> {
    if (!snapshot) {
      throw new BadRequestException('Thiếu snapshot rollback.');
    }

    const data: Record<string, unknown> = {};
    for (const field of this.config.fields) {
      if (Object.prototype.hasOwnProperty.call(snapshot, field.name)) {
        data[field.name] = snapshot[field.name];
      }
    }
    return data;
  }

  private async findDocumentOrThrow(
    model: Model<AnyDocument>,
    id: string,
  ): Promise<AnyDocument> {
    const document = await this.findDocumentById(model, id);
    if (!document) {
      throw new NotFoundException(`Không tìm thấy ${this.config.label}.`);
    }
    return document;
  }

  private async findDocumentById(
    model: Model<AnyDocument>,
    id: string,
  ): Promise<AnyDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return model.findById(id).exec();
  }

  private async ensureUniqueTitle(
    model: Model<AnyDocument>,
    payload: Record<string, unknown>,
    excludeId = '',
  ): Promise<void> {
    const title = String(payload[this.config.titleField] || '').trim();
    if (!title) return;

    const filter: Record<string, unknown> = {
      [this.config.titleField]: { $regex: this.createFlexibleRegex(title) },
    };
    if (excludeId) {
      filter._id = { $ne: new Types.ObjectId(excludeId) };
    }

    const exists = await model.exists(filter);
    if (exists) {
      throw new BadRequestException(
        `${this.config.titleField} của ${this.config.label} đã tồn tại.`,
      );
    }
  }

  /**
   * Resolve ID test cho update/delete khi client gửi ID production hoặc dữ liệu chưa có map.
   */
  private async resolveTestTargetId(
    targetId: string,
    payload: Record<string, unknown>,
  ): Promise<string> {
    return this.targetResolver.resolveTestTargetId({
      module: this.module,
      targetId,
      invalidIdMessage: `ID ${this.config.label} không hợp lệ.`,
      findTestById: (id) => this.findDocumentById(this.testModel, id),
      findProductionById: (id) => this.findDocumentById(this.productionModel, id),
      findTestByPayload: () =>
        this.findTestIdByTitle(payload[this.config.titleField]),
      findTestByProduction: (productionDocument) => {
        const snapshot = this.buildSnapshot(productionDocument);
        return this.findTestIdByTitle(snapshot[this.config.titleField]);
      },
    });
  }

  /**
   * Tìm bản ghi test theo title để hỗ trợ dữ liệu cũ chưa có target map.
   */
  private async findTestIdByTitle(value: unknown): Promise<string> {
    const title = this.normalizeText(value);
    if (!title) return '';

    const matched = await this.testModel
      .findOne({
        [this.config.titleField]: { $regex: this.createFlexibleRegex(title) },
      })
      .sort({ updatedAt: -1 })
      .exec();
    return matched ? String(matched._id || '') : '';
  }

  private async resolveProductionId(
    changeRequest: ChangeRequestDocument,
  ): Promise<string> {
    const testTargetId = String(changeRequest.staging?.testTargetId || '');
    const directTargetId = String(changeRequest.targetId || '').trim();

    return this.productionTargetResolver.resolveProductionTargetId({
      module: this.module,
      label: this.config.label,
      targetId: directTargetId,
      testTargetId,
      sourceRequestId: changeRequest.requestId,
      findProductionById: (id) => this.findDocumentById(this.productionModel, id),
      findProductionByPayload: () =>
        this.findProductionIdByTitleFallback(changeRequest),
    });
  }

  /**
   * Fallback theo title giúp xử lý dữ liệu production cũ chưa có target map.
   */
  private async findProductionIdByTitleFallback(
    changeRequest: ChangeRequestDocument,
  ): Promise<string> {
    const title = this.normalizeText(
      changeRequest.preview?.after?.[this.config.titleField] ||
        changeRequest.preview?.before?.[this.config.titleField],
    );
    if (!title) return '';

    const matched = await this.productionModel
      .findOne({
        [this.config.titleField]: { $regex: this.createFlexibleRegex(title) },
      })
      .exec();
    return matched ? String(matched._id || '') : '';
  }

  private async saveTargetMap(
    changeRequest: ChangeRequestDocument,
    document: AnyDocument,
  ): Promise<void> {
    const testTargetId = String(changeRequest.staging?.testTargetId || '');
    const productionTargetId = String(document._id || '');
    if (!testTargetId || !productionTargetId) return;

    await this.targetMapRepository.upsert({
      module: this.module,
      testTargetId,
      productionTargetId,
      sourceRequestId: changeRequest.requestId,
    });
  }

  private buildStageResult(input: {
    operation: ChangeOperation;
    targetId: string;
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
    payload: Record<string, unknown>;
  }): ApprovalStageResult {
    const snapshot = input.after || input.before || {};
    const actionLabel =
      input.operation === ChangeOperation.CREATE
        ? 'Tạo'
        : input.operation === ChangeOperation.UPDATE
          ? 'Cập nhật'
          : 'Xóa';

    return {
      testTargetId: input.targetId,
      targetLabel: String(snapshot[this.config.titleField] || input.targetId),
      summary: `${actionLabel} ${this.config.label}`,
      preview: {
        before: input.before,
        after: input.after,
        changedFields: Object.keys(input.payload),
      },
      stagedData: input.after || input.before,
    };
  }

  private buildSnapshot(document: AnyDocument): Record<string, unknown> {
    const raw =
      typeof document.toObject === 'function'
        ? document.toObject({ virtuals: true })
        : { ...document };
    const id = String(raw.id || raw._id || document._id || '');
    return { ...raw, id };
  }

  private async normalizeOrders(model: Model<AnyDocument>): Promise<void> {
    const sort: Record<string, 1 | -1> =
      this.config.orderDirection === 'asc'
        ? { order: 1, updatedAt: -1, createdAt: 1, _id: 1 }
        : { order: -1, createdAt: -1, _id: 1 };
    const items = await model
      .find({}, '_id order createdAt updatedAt')
      .sort(sort)
      .lean()
      .exec();
    const total = items.length;
    const operations = items.flatMap((item, index) => {
      const desiredOrder =
        this.config.orderDirection === 'asc' ? index + 1 : total - index;
      return Number(item.order) === desiredOrder
        ? []
        : [
            {
              updateOne: {
                filter: { _id: item._id },
                update: { $set: { order: desiredOrder } },
              },
            },
          ];
    });

    if (operations.length > 0) {
      await model.bulkWrite(operations, { ordered: true });
    }
  }

  private async findLastOrder(model: Model<AnyDocument>): Promise<number> {
    const last = await model
      .findOne({}, { order: 1 })
      .sort({ order: -1, createdAt: -1 })
      .lean<{ order?: number }>()
      .exec();
    return Number.isInteger(last?.order) ? Number(last?.order) : 0;
  }

  private ensureDateRangeValid(startDate: unknown, endDate: unknown): void {
    const start =
      startDate instanceof Date
        ? startDate
        : startDate
          ? new Date(String(startDate))
          : null;
    const end =
      endDate instanceof Date
        ? endDate
        : endDate
          ? new Date(String(endDate))
          : null;
    if (start && end && end.getTime() <= start.getTime()) {
      throw new BadRequestException('Ngày kết thúc phải sau ngày bắt đầu.');
    }
  }

  private normalizeText(value: unknown): string {
    return String(value ?? '')
      .normalize('NFC')
      .trim()
      .replace(/\s+/g, ' ');
  }

  private normalizeDate(value: unknown): Date | null {
    if (value === null || value === undefined || value === '') return null;
    const date = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException('Ngày không hợp lệ.');
    }
    return date;
  }

  private normalizeOrder(value: unknown): number {
    const order = Number.parseInt(String(value), 10);
    if (!Number.isInteger(order) || order < 0) {
      throw new BadRequestException(
        'Thứ tự hiển thị phải là số nguyên không âm.',
      );
    }
    return order;
  }

  private isDifferentDate(oldValue: unknown, nextValue: unknown): boolean {
    const oldTime = oldValue ? new Date(String(oldValue)).getTime() : null;
    const nextTime = nextValue ? new Date(String(nextValue)).getTime() : null;
    return oldTime !== nextTime;
  }

  private createFlexibleRegex(value: string): RegExp {
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`^${escaped.replace(/\s+/g, '\\s+')}$`, 'i');
  }

  private requireObjectId(value?: string): string {
    const id = String(value || '').trim();
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(`ID ${this.config.label} không hợp lệ.`);
    }
    return id;
  }

  protected async cleanupChangedAssetUrls(
    _before?: Record<string, unknown> | null,
    _after?: Record<string, unknown> | null,
  ): Promise<void> {
    // Handler media có thể override để dọn file stage khi rollback.
  }

  protected async cleanupReplacedProductionAssetUrls(
    _before?: Record<string, unknown> | null,
    _after?: Record<string, unknown> | null,
  ): Promise<void> {
    // Handler media có thể override để dọn file cũ sau khi production update thành công.
  }

  protected async cleanupRemovedProductionAssetUrls(
    _snapshot?: Record<string, unknown> | null,
  ): Promise<void> {
    // Handler media có thể override để dọn file khi production delete thành công.
  }
}
