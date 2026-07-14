import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  normalizeMultilineContent,
  normalizeQuestionContent,
  sanitizeId,
} from '../../../common/utils/text-sanitizer.util';
import {
  DICTIONARY_BULK_AUTO_ANNOTATE_ACTION,
  DICTIONARY_BULK_JOB_MODULE,
  DICTIONARY_MODEL_NAME,
  DictionaryAnnotationService,
} from 'src/modules/dictionaries/public-api';
import {
  APPROVAL_PRODUCTION_CONNECTION_NAME,
  ChangeModule,
  ChangeOperation,
} from '../constants/approval.constants';
import { APPROVAL_PRODUCTION_DICTIONARY_ANNOTATION_SERVICE } from '../constants/approval-provider-tokens.constant';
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

type DictionaryPayload = {
  translations?: Record<string, any>;
  autoAnnotateEnabled?: boolean;
};

type DictionarySnapshot = Record<string, unknown>;

@Injectable()
export class DictionaryApprovalHandler
  implements ApprovalHandler, OnApplicationBootstrap
{
  readonly module = ChangeModule.DICTIONARY;

  constructor(
    @InjectModel(DICTIONARY_MODEL_NAME)
    private readonly testModel: Model<any>,
    @InjectModel(DICTIONARY_MODEL_NAME, APPROVAL_PRODUCTION_CONNECTION_NAME)
    private readonly productionModel: Model<any>,
    private readonly testAnnotationService: DictionaryAnnotationService,
    @Inject(APPROVAL_PRODUCTION_DICTIONARY_ANNOTATION_SERVICE)
    private readonly productionAnnotationService: DictionaryAnnotationService,
    private readonly targetMapRepository: ChangeTargetMapRepository,
    private readonly targetResolver: ApprovalTargetResolverService,
    private readonly productionTargetResolver: ApprovalProductionTargetResolverService,
    private readonly registry: ApprovalModuleRegistryService,
  ) {}

  /**
   * Đăng ký handler dictionary vào approval core sau khi DI đã khởi tạo đầy đủ.
   */
  onApplicationBootstrap(): void {
    this.registry.register(this);
  }

  /**
   * Stage dữ liệu dictionary trên DB test để người duyệt xem đúng trạng thái sẽ áp dụng.
   */
  async stage(context: ApprovalStageContext): Promise<ApprovalStageResult> {
    if (context.operation === ChangeOperation.CREATE) {
      return this.stageCreate(context);
    }
    if (context.operation === ChangeOperation.UPDATE) {
      return this.isBulkAutoAnnotatePayload(context.payload)
        ? this.stageBulkAutoAnnotate(context)
        : this.stageUpdate(context);
    }
    if (context.operation === ChangeOperation.DELETE) {
      return this.stageDelete(context);
    }

    throw new BadRequestException(
      'Loại thao tác dictionary không được hỗ trợ.',
    );
  }

  /**
   * Áp dụng request đã duyệt sang production, bao gồm đồng bộ/chùi annotation liên quan.
   */
  async apply(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalApplyResult> {
    if (changeRequest.operation === ChangeOperation.CREATE) {
      return this.applyCreate(changeRequest);
    }
    if (changeRequest.operation === ChangeOperation.UPDATE) {
      return this.isBulkAutoAnnotatePayload(changeRequest.payload)
        ? this.applyBulkAutoAnnotate(changeRequest)
        : this.applyUpdate(changeRequest);
    }
    if (changeRequest.operation === ChangeOperation.DELETE) {
      return this.applyDelete(changeRequest);
    }

    throw new BadRequestException(
      'Loại thao tác dictionary không được hỗ trợ.',
    );
  }

  /**
   * Rollback thay đổi trên DB test khi request bị từ chối.
   */
  async rollback(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalRollbackResult> {
    const testTargetId = sanitizeId(changeRequest.staging?.testTargetId);
    if (!testTargetId) return { skipped: true, reason: 'missing_test_target' };

    if (changeRequest.operation === ChangeOperation.CREATE) {
      const deleted = await this.deleteDocument(this.testModel, testTargetId);
      await this.testAnnotationService.cleanupByDictionaryId(testTargetId);
      return this.buildSnapshot(deleted);
    }

    if (changeRequest.operation === ChangeOperation.UPDATE) {
      if (this.isBulkAutoAnnotatePayload(changeRequest.payload)) {
        return this.rollbackBulkAutoAnnotate(changeRequest);
      }

      const restored = await this.restoreDocumentFromSnapshot(
        this.testModel,
        testTargetId,
        changeRequest.preview?.before || null,
      );
      await this.syncAnnotation(this.testAnnotationService, restored);
      return this.buildSnapshot(restored);
    }

    if (changeRequest.operation === ChangeOperation.DELETE) {
      const restored = await this.recreateDocumentFromSnapshot(
        this.testModel,
        testTargetId,
        changeRequest.preview?.before || null,
      );
      await this.syncAnnotation(this.testAnnotationService, restored);
      return this.buildSnapshot(restored);
    }

    return { skipped: true, reason: 'unsupported_operation' };
  }

  private async stageCreate(
    context: ApprovalStageContext,
  ): Promise<ApprovalStageResult> {
    const payload = this.normalizeCreatePayload(context.payload);
    if (payload.translations) {
      for (const lang of Object.keys(payload.translations)) {
        if (payload.translations[lang]?.term) {
          await this.ensureUniqueTerm(
            this.testModel,
            payload.translations[lang].term,
          );
        }
      }
    }
    const created = await this.testModel.create(payload);
    await this.syncAnnotation(this.testAnnotationService, created);

    const after = this.buildSnapshot(created);
    return this.buildStageResult({
      operation: ChangeOperation.CREATE,
      testTargetId: sanitizeId(created._id),
      before: null,
      after,
      payload,
    });
  }

  private async stageUpdate(
    context: ApprovalStageContext,
  ): Promise<ApprovalStageResult> {
    const payload = this.normalizeUpdatePayload(context.payload);
    const targetId = await this.resolveTestTargetId(context.targetId, payload);
    const current = await this.findDocumentOrThrow(this.testModel, targetId);
    const before = this.buildSnapshot(current);
    if (payload.translations) {
      for (const lang of Object.keys(payload.translations)) {
        const newTerm = payload.translations[lang]?.term;
        const oldTerm = current.translations?.get(lang as any)?.term;
        if (newTerm && newTerm !== oldTerm) {
          await this.ensureUniqueTerm(this.testModel, newTerm, targetId);
        }
      }
    }

    const updated = await this.updateDocument(
      this.testModel,
      targetId,
      payload,
    );
    if (
      this.shouldSyncAnnotation(before, this.buildSnapshot(updated), payload)
    ) {
      await this.syncAnnotation(this.testAnnotationService, updated);
    }

    const after = this.buildSnapshot(updated);
    return this.buildStageResult({
      operation: ChangeOperation.UPDATE,
      testTargetId: targetId,
      before,
      after,
      payload,
    });
  }

  private async stageDelete(
    context: ApprovalStageContext,
  ): Promise<ApprovalStageResult> {
    const targetId = await this.resolveTestTargetId(context.targetId, {});
    const deleted = await this.deleteDocument(this.testModel, targetId);
    await this.testAnnotationService.cleanupByDictionaryId(targetId);

    const before = this.buildSnapshot(deleted);
    return this.buildStageResult({
      operation: ChangeOperation.DELETE,
      testTargetId: targetId,
      before,
      after: null,
      payload: { deleted: true },
    });
  }

  private async stageBulkAutoAnnotate(
    context: ApprovalStageContext,
  ): Promise<ApprovalStageResult> {
    const payload = this.normalizeBulkPayload(context.payload);
    const dictionaries = await this.findExistingDictionaries(
      this.testModel,
      payload.dictionaryIds,
    );
    const before = dictionaries.map((item) => this.buildSnapshot(item));
    const changed = dictionaries.filter(
      (item) => Boolean(item.autoAnnotateEnabled) !== payload.enabled,
    );

    if (changed.length > 0) {
      const changedIds = changed.map((item) => sanitizeId(item._id));
      await this.updateAutoAnnotateByIds(
        this.testModel,
        changedIds,
        payload.enabled,
      );
      await this.testAnnotationService.syncBulk({
        dictionaries: changed.map((item) => ({
          dictionaryId: sanitizeId(item._id),
          translations: item.translations
            ? Object.fromEntries(
                typeof item.translations.entries === 'function'
                  ? item.translations.entries()
                  : Object.entries(item.translations),
              )
            : {},
          enabled: payload.enabled,
        })),
      });
    }

    const afterDocuments = await this.findExistingDictionaries(
      this.testModel,
      payload.dictionaryIds,
    );
    const after = afterDocuments.map((item) => this.buildSnapshot(item));

    return {
      testTargetId: payload.dictionaryIds[0],
      targetLabel: 'Cập nhật auto annotate từ điển',
      summary: `Cập nhật auto annotate cho ${changed.length}/${payload.dictionaryIds.length} thuật ngữ`,
      payload,
      preview: {
        before: { items: before },
        after: { items: after },
        changedFields: ['autoAnnotateEnabled'],
      },
      stagedData: {
        mode: DICTIONARY_BULK_JOB_MODULE,
        changedCount: changed.length,
        totalTargets: payload.dictionaryIds.length,
      },
    };
  }

  private async applyCreate(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalApplyResult> {
    const payload = this.normalizeCreatePayload(changeRequest.payload);
    const forcedId = this.getSafeObjectId(changeRequest.staging?.testTargetId);
    if (payload.translations) {
      for (const lang of Object.keys(payload.translations)) {
        if (payload.translations[lang]?.term) {
          await this.ensureUniqueTerm(
            this.productionModel,
            payload.translations[lang].term,
          );
        }
      }
    }

    const created = await this.productionModel.create({
      ...payload,
      ...(forcedId ? { _id: forcedId } : {}),
    });
    await this.syncAnnotation(this.productionAnnotationService, created);
    await this.saveTargetMap(changeRequest, sanitizeId(created._id));
    return this.buildSnapshot(created);
  }

  private async applyUpdate(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalApplyResult> {
    const productionId = await this.resolveProductionId(changeRequest);
    const current = await this.findDocumentOrThrow(
      this.productionModel,
      productionId,
    );
    const before = this.buildSnapshot(current);
    const payload = this.normalizeUpdatePayload(changeRequest.payload);
    if (payload.translations) {
      for (const lang of Object.keys(payload.translations)) {
        const newTerm = payload.translations[lang]?.term;
        const oldTerm = current.translations?.get(lang as any)?.term;
        if (newTerm && newTerm !== oldTerm) {
          await this.ensureUniqueTerm(
            this.productionModel,
            newTerm,
            productionId,
          );
        }
      }
    }

    const updated = await this.updateDocument(
      this.productionModel,
      productionId,
      payload,
    );
    if (
      this.shouldSyncAnnotation(before, this.buildSnapshot(updated), payload)
    ) {
      await this.syncAnnotation(this.productionAnnotationService, updated);
    }
    await this.saveTargetMap(changeRequest, productionId);

    return this.buildSnapshot(updated);
  }

  private async applyDelete(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalApplyResult> {
    const productionId = await this.resolveProductionId(changeRequest);
    const deleted = await this.deleteDocument(
      this.productionModel,
      productionId,
    );
    await this.productionAnnotationService.cleanupByDictionaryId(productionId);
    await this.targetMapRepository.removeByProductionId(
      ChangeModule.DICTIONARY,
      productionId,
    );

    return this.buildSnapshot(deleted);
  }

  private async applyBulkAutoAnnotate(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalApplyResult> {
    const payload = this.normalizeBulkPayload(changeRequest.payload);
    const productionIds = await this.resolveProductionIdsForBulk(changeRequest);
    const dictionaries = await this.findExistingDictionaries(
      this.productionModel,
      productionIds,
    );
    const changed = dictionaries.filter(
      (item) => Boolean(item.autoAnnotateEnabled) !== payload.enabled,
    );

    if (changed.length > 0) {
      const changedIds = changed.map((item) => sanitizeId(item._id));
      await this.updateAutoAnnotateByIds(
        this.productionModel,
        changedIds,
        payload.enabled,
      );
      await this.productionAnnotationService.syncBulk({
        dictionaries: changed.map((item) => ({
          dictionaryId: sanitizeId(item._id),
          translations: item.translations
            ? Object.fromEntries(
                typeof item.translations.entries === 'function'
                  ? item.translations.entries()
                  : Object.entries(item.translations),
              )
            : {},
          enabled: payload.enabled,
        })),
      });
    }

    return {
      mode: DICTIONARY_BULK_JOB_MODULE,
      action: DICTIONARY_BULK_AUTO_ANNOTATE_ACTION,
      enabled: payload.enabled,
      totalTargets: productionIds.length,
      changedCount: changed.length,
    };
  }

  private async rollbackBulkAutoAnnotate(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalRollbackResult> {
    const beforeItems = this.getPreviewItems(changeRequest.preview?.before);
    const restoreIds = beforeItems
      .map((item) => sanitizeId(item.id || item._id))
      .filter(Boolean);
    if (restoreIds.length === 0) {
      return { skipped: true, reason: 'missing_bulk_snapshot' };
    }

    for (const item of beforeItems) {
      const dictionaryId = sanitizeId(item.id || item._id);
      if (!dictionaryId) continue;

      await this.testModel
        .findByIdAndUpdate(
          dictionaryId,
          { $set: { autoAnnotateEnabled: Boolean(item.autoAnnotateEnabled) } },
          { runValidators: true },
        )
        .exec();
    }

    const restored = await this.findExistingDictionaries(
      this.testModel,
      restoreIds,
    );
    await this.testAnnotationService.syncBulk({
      dictionaries: restored.map((item) => ({
        dictionaryId: sanitizeId(item._id),
        translations: item.translations
          ? Object.fromEntries(
              typeof item.translations.entries === 'function'
                ? item.translations.entries()
                : Object.entries(item.translations),
            )
          : {},
        enabled: Boolean(item.autoAnnotateEnabled),
      })),
    });

    return {
      restoredCount: restored.length,
      ids: restored.map((item) => sanitizeId(item._id)),
    };
  }

  private normalizeCreatePayload(payload?: Record<string, unknown> | null) {
    const translations = (payload?.translations as Record<string, any>) || {};
    if (Object.keys(translations).length === 0) {
      throw new BadRequestException('Bản dịch không được để trống.');
    }

    const normalizedTranslations: Record<string, any> = {};
    for (const [lang, t] of Object.entries(translations)) {
      const term = normalizeQuestionContent(t.term);
      const definition = normalizeMultilineContent(t.definition);
      if (!term)
        throw new BadRequestException(
          `Thuật ngữ (${lang}) không được để trống.`,
        );
      if (!definition)
        throw new BadRequestException(
          `Nội dung thuật ngữ (${lang}) không được để trống.`,
        );
      normalizedTranslations[lang] = { term, definition };
    }

    return {
      translations: normalizedTranslations,
      autoAnnotateEnabled: Boolean(payload?.autoAnnotateEnabled),
    };
  }

  private normalizeUpdatePayload(
    payload?: Record<string, unknown> | null,
  ): DictionaryPayload {
    const normalized: DictionaryPayload = {};
    if (Object.prototype.hasOwnProperty.call(payload || {}, 'translations')) {
      const translations = (payload?.translations as Record<string, any>) || {};
      const normalizedTranslations: Record<string, any> = {};
      for (const [lang, t] of Object.entries(translations)) {
        const term = normalizeQuestionContent(t.term);
        const definition = normalizeMultilineContent(t.definition);
        if (!term)
          throw new BadRequestException(
            `Thuật ngữ (${lang}) không được để trống.`,
          );
        if (!definition)
          throw new BadRequestException(
            `Nội dung thuật ngữ (${lang}) không được để trống.`,
          );
        normalizedTranslations[lang] = { term, definition };
      }
      normalized.translations = normalizedTranslations;
    }
    if (
      Object.prototype.hasOwnProperty.call(payload || {}, 'autoAnnotateEnabled')
    ) {
      normalized.autoAnnotateEnabled = Boolean(payload?.autoAnnotateEnabled);
    }
    if (Object.keys(normalized).length === 0) {
      throw new BadRequestException('Cần ít nhất 1 trường để cập nhật.');
    }

    return normalized;
  }

  private normalizeBulkPayload(payload?: Record<string, unknown> | null) {
    if (!this.isBulkAutoAnnotatePayload(payload)) {
      throw new BadRequestException('Payload bulk auto annotate không hợp lệ.');
    }

    const dictionaryIds = Array.isArray(payload.dictionaryIds)
      ? payload.dictionaryIds.map((item) => this.requireObjectId(item))
      : [];
    const uniqueIds = Array.from(new Set(dictionaryIds));
    if (uniqueIds.length === 0) {
      throw new BadRequestException('Cần chọn ít nhất một thuật ngữ.');
    }

    return {
      action: DICTIONARY_BULK_AUTO_ANNOTATE_ACTION,
      dictionaryIds: uniqueIds,
      enabled: Boolean(payload.enabled),
      totalTargets: uniqueIds.length,
    };
  }

  private isBulkAutoAnnotatePayload(
    payload?: Record<string, unknown> | null,
  ): payload is Record<string, unknown> {
    return (
      payload?.action === DICTIONARY_BULK_AUTO_ANNOTATE_ACTION &&
      Array.isArray(payload.dictionaryIds)
    );
  }

  private async ensureUniqueTerm(
    model: Model<any>,
    term: string,
    excludeId?: string,
  ): Promise<void> {
    const filter: Record<string, unknown> = {
      term: this.buildExactTermRegex(term),
    };
    if (excludeId) filter._id = { $ne: new Types.ObjectId(excludeId) };

    const exists = await model.exists(filter).exec();
    if (exists) {
      throw new ConflictException('Thuật ngữ đã tồn tại.');
    }
  }

  private buildExactTermRegex(term: string): RegExp {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`^${escaped.replace(/\s+/g, '\\s+')}$`, 'i');
  }

  private async findDocumentOrThrow(
    model: Model<any>,
    id: string,
  ): Promise<any> {
    const document = await model.findById(id).exec();
    if (!document) throw new NotFoundException('Không tìm thấy từ điển.');
    return document;
  }

  /**
   * Resolve ID từ điển trên DB test từ direct id, target map hoặc thuật ngữ.
   */
  private async resolveTestTargetId(
    targetId: unknown,
    payload: DictionaryPayload,
  ): Promise<string> {
    return this.targetResolver.resolveTestTargetId({
      module: ChangeModule.DICTIONARY,
      targetId: this.requireObjectId(targetId),
      invalidIdMessage: 'ID từ điển không hợp lệ.',
      findTestById: (id) => this.findDocumentById(this.testModel, id),
      findProductionById: (id) =>
        this.findDocumentById(this.productionModel, id),
      findTestByPayload: () => this.findTestIdByTerm(payload.translations),
      findTestByProduction: (productionDictionary) =>
        this.findTestIdByTerm(
          productionDictionary.translations
            ? Object.fromEntries(
                typeof productionDictionary.translations.entries === 'function'
                  ? productionDictionary.translations.entries()
                  : Object.entries(productionDictionary.translations),
              )
            : {},
        ),
    });
  }

  private async findDocumentById(
    model: Model<any>,
    id: string,
  ): Promise<any | null> {
    return Types.ObjectId.isValid(id) ? model.findById(id).exec() : null;
  }

  private async findTestIdByTerm(term: unknown): Promise<string> {
    return this.findDictionaryIdByTerm(this.testModel, term);
  }

  /**
   * Tìm từ điển production theo thuật ngữ khi chưa có target map.
   */
  private async findProductionIdByTerm(term: unknown): Promise<string> {
    return this.findDictionaryIdByTerm(this.productionModel, term);
  }

  /**
   * So khớp thuật ngữ theo regex exact đã normalize để tránh lệch hoa thường/khoảng trắng.
   */
  private async findDictionaryIdByTerm(
    model: Model<any>,
    translationsMap: unknown,
  ): Promise<string> {
    const translations = translationsMap as Record<string, any>;
    if (!translations || Object.keys(translations).length === 0) return '';

    const primaryTerm =
      translations['vi']?.term || Object.values(translations)[0]?.term;
    const normalizedTerm = normalizeQuestionContent(primaryTerm);
    if (!normalizedTerm) return '';

    // The document in db stores translations as Map, we check vi term
    const found = await model
      .findOne({
        'translations.vi.term': this.buildExactTermRegex(normalizedTerm),
      })
      .sort({ updatedAt: -1 })
      .exec();
    return sanitizeId(found?._id);
  }

  private async findExistingDictionaries(
    model: Model<any>,
    ids: string[],
  ): Promise<any[]> {
    const documents = await model.find({ _id: { $in: ids } }).exec();
    if (documents.length === 0) {
      throw new NotFoundException('Không tìm thấy từ điển cần xử lý.');
    }
    return documents;
  }

  private async updateDocument(
    model: Model<any>,
    id: string,
    payload: DictionaryPayload,
  ): Promise<any> {
    const updated = await model
      .findByIdAndUpdate(
        id,
        { $set: payload },
        { new: true, runValidators: true },
      )
      .exec();
    if (!updated) throw new NotFoundException('Không tìm thấy từ điển.');
    return updated;
  }

  private async updateAutoAnnotateByIds(
    model: Model<any>,
    ids: string[],
    enabled: boolean,
  ): Promise<void> {
    if (ids.length === 0) return;

    await model
      .updateMany(
        { _id: { $in: ids } },
        { $set: { autoAnnotateEnabled: enabled } },
      )
      .exec();
  }

  private async deleteDocument(model: Model<any>, id: string): Promise<any> {
    const deleted = await model.findByIdAndDelete(id).exec();
    if (!deleted) throw new NotFoundException('Không tìm thấy từ điển.');
    return deleted;
  }

  private async restoreDocumentFromSnapshot(
    model: Model<any>,
    id: string,
    snapshot?: Record<string, unknown> | null,
  ): Promise<any> {
    const payload = this.extractPersistedFields(snapshot);
    const restored = await model
      .findByIdAndUpdate(
        id,
        { $set: payload },
        { new: true, runValidators: true },
      )
      .exec();
    if (!restored) throw new NotFoundException('Không tìm thấy từ điển.');
    return restored;
  }

  private async recreateDocumentFromSnapshot(
    model: Model<any>,
    id: string,
    snapshot?: Record<string, unknown> | null,
  ): Promise<any> {
    const payload = this.extractPersistedFields(snapshot);
    return model.create({
      ...payload,
      _id: new Types.ObjectId(id),
    });
  }

  private extractPersistedFields(
    snapshot?: Record<string, unknown> | null,
  ): DictionaryPayload {
    if (!snapshot) throw new BadRequestException('Thiếu snapshot rollback.');

    const translations = (snapshot.translations as Record<string, any>) || {};
    const normalizedTranslations: Record<string, any> = {};
    for (const [lang, t] of Object.entries(translations)) {
      normalizedTranslations[lang] = {
        term: normalizeQuestionContent(t.term),
        definition: normalizeMultilineContent(t.definition),
      };
    }

    return {
      translations: normalizedTranslations,
      autoAnnotateEnabled: Boolean(snapshot.autoAnnotateEnabled),
    };
  }

  private buildSnapshot(document?: any | null): DictionarySnapshot {
    if (!document) return {};

    const raw = document.toObject({ virtuals: true });
    return {
      id: sanitizeId(raw._id),
      _id: sanitizeId(raw._id),
      translations:
        raw.translations instanceof Map
          ? Object.fromEntries(raw.translations.entries())
          : raw.translations,
      autoAnnotateEnabled: Boolean(raw.autoAnnotateEnabled),
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
    };
  }

  private buildStageResult(input: {
    operation: ChangeOperation;
    testTargetId: string;
    before: DictionarySnapshot | null;
    after: DictionarySnapshot | null;
    payload: Record<string, unknown>;
  }): ApprovalStageResult {
    return {
      testTargetId: input.testTargetId,
      targetLabel: String(
        (input.after?.translations as any)?.['vi']?.term ||
          (input.before?.translations as any)?.['vi']?.term ||
          '',
      ),
      summary: this.buildSummary(input.operation, input.after || input.before),
      payload: input.payload,
      preview: {
        before: input.before,
        after: input.after,
        changedFields: this.getChangedFields(input.before, input.after),
      },
      stagedData: input.after || { id: input.testTargetId },
    };
  }

  private buildSummary(
    operation: ChangeOperation,
    snapshot?: DictionarySnapshot | null,
  ): string {
    const term = String(
      (snapshot?.translations as any)?.['vi']?.term || 'thuật ngữ',
    );
    if (operation === ChangeOperation.CREATE) return `Tạo thuật ngữ "${term}"`;
    if (operation === ChangeOperation.UPDATE) {
      return `Cập nhật thuật ngữ "${term}"`;
    }
    return `Xóa thuật ngữ "${term}"`;
  }

  private getChangedFields(
    before?: DictionarySnapshot | null,
    after?: DictionarySnapshot | null,
  ): string[] {
    if (!before) return Object.keys(after || {});
    if (!after) return ['deleted'];

    return ['term', 'definition', 'autoAnnotateEnabled'].filter(
      (field) => before[field] !== after[field],
    );
  }

  private shouldSyncAnnotation(
    before: DictionarySnapshot,
    after: DictionarySnapshot,
    payload: DictionaryPayload,
  ): boolean {
    const beforeTerm = (before.translations as any)?.['vi']?.term;
    const afterTerm = (after.translations as any)?.['vi']?.term;
    const termChanged = beforeTerm !== afterTerm;
    const autoFlagChanged =
      Object.prototype.hasOwnProperty.call(payload, 'autoAnnotateEnabled') &&
      before.autoAnnotateEnabled !== after.autoAnnotateEnabled;

    return (
      autoFlagChanged ||
      (termChanged &&
        (Boolean(before.autoAnnotateEnabled) ||
          Boolean(after.autoAnnotateEnabled)))
    );
  }

  private async syncAnnotation(
    service: DictionaryAnnotationService,
    document: any,
  ): Promise<void> {
    await service.syncOne({
      dictionaryId: sanitizeId(document._id),
      translations: document.translations
        ? Object.fromEntries(
            typeof document.translations.entries === 'function'
              ? document.translations.entries()
              : Object.entries(document.translations),
          )
        : {},
      enabled: Boolean(document.autoAnnotateEnabled),
    });
  }

  private async resolveProductionId(
    changeRequest: ChangeRequestDocument,
  ): Promise<string> {
    const testTargetId = sanitizeId(
      changeRequest.staging?.testTargetId || changeRequest.targetId,
    );

    return this.productionTargetResolver.resolveProductionTargetId({
      module: ChangeModule.DICTIONARY,
      label: 'từ điển',
      targetId: changeRequest.targetId,
      testTargetId,
      sourceRequestId: changeRequest.requestId,
      findProductionById: (id) =>
        this.findDocumentById(this.productionModel, id),
      findProductionByPayload: () =>
        this.findProductionIdByTerm(
          changeRequest.preview?.before?.translations ||
            changeRequest.preview?.after?.translations,
        ),
    });
  }

  private async resolveProductionIdsForBulk(
    changeRequest: ChangeRequestDocument,
  ): Promise<string[]> {
    const payload = this.normalizeBulkPayload(changeRequest.payload);
    const beforeItems = this.getPreviewItems(changeRequest.preview?.before);
    const resolvedIds: string[] = [];

    for (const [index, testId] of payload.dictionaryIds.entries()) {
      const mappedId = await this.targetMapRepository.findProductionId(
        ChangeModule.DICTIONARY,
        testId,
      );
      if (mappedId) {
        resolvedIds.push(mappedId);
        continue;
      }

      const directId = this.getSafeObjectId(testId);
      if (directId) {
        const directExists = await this.productionModel
          .exists({ _id: directId })
          .exec();
        if (directExists) {
          resolvedIds.push(directId.toHexString());
          continue;
        }
      }

      const fallbackTerm = String(
        (beforeItems[index]?.translations as any)?.['vi']?.term || '',
      ).trim();
      const matched = fallbackTerm
        ? await this.productionModel
            .findOne({
              'translations.vi.term': this.buildExactTermRegex(fallbackTerm),
            })
            .exec()
        : null;
      if (matched) resolvedIds.push(sanitizeId(matched._id));
    }

    if (resolvedIds.length === 0) {
      throw new NotFoundException(
        'Không resolve được danh sách từ điển production.',
      );
    }

    return Array.from(new Set(resolvedIds));
  }

  private async saveTargetMap(
    changeRequest: ChangeRequestDocument,
    productionTargetId: string,
  ): Promise<void> {
    const testTargetId = sanitizeId(
      changeRequest.staging?.testTargetId || changeRequest.targetId,
    );
    if (!testTargetId || !productionTargetId) return;

    await this.targetMapRepository.upsert({
      module: ChangeModule.DICTIONARY,
      testTargetId,
      productionTargetId,
      sourceRequestId: changeRequest.requestId,
    });
  }

  private getPreviewItems(
    snapshot?: Record<string, unknown> | null,
  ): DictionarySnapshot[] {
    return Array.isArray(snapshot?.items)
      ? (snapshot.items as DictionarySnapshot[])
      : [];
  }

  private requireObjectId(value: unknown): string {
    const id = sanitizeId(value);
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID từ điển không hợp lệ.');
    }
    return id;
  }

  private getSafeObjectId(value: unknown): Types.ObjectId | null {
    const id = sanitizeId(value);
    return Types.ObjectId.isValid(id) ? new Types.ObjectId(id) : null;
  }
}
