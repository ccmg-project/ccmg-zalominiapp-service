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
  STORAGE_SERVICE,
  type IStorageService,
} from '../../../common/storage/storage.interface';
import {
  Question,
  QuestionDocument,
  QuestionStatus,
} from '../../question/schemas/question.schema';
import {
  QUESTION_BULK_ACTIONS,
  QUESTION_EXAM_HISTORY_SYNC_ACTION,
} from '../../question/constants/question-approval-actions.constant';
import { QuestionPayloadNormalizerService } from '../../question/services/question-payload-normalizer.service';
import { Exam, ExamDocument } from '../../exams/schemas/exam.schema';
import {
  ExamHistory,
  ExamHistoryDocument,
} from '../../exams/schemas/exam-history.schema';
import {
  APPROVAL_PRODUCTION_CONNECTION_NAME,
  ChangeModule,
  ChangeOperation,
  ChangeStatus,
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
import { ChangeRequestRepository } from '../repositories/change-request.repository';
import { ChangeRequestDocument } from '../schemas/change-request.schema';

type QuestionSnapshot = Record<string, unknown>;

@Injectable()
export class QuestionApprovalHandler
  implements ApprovalHandler, OnApplicationBootstrap
{
  readonly module = ChangeModule.QUESTION;

  constructor(
    @InjectModel(Question.name)
    private readonly testModel: Model<QuestionDocument>,
    @InjectModel(Question.name, APPROVAL_PRODUCTION_CONNECTION_NAME)
    private readonly productionModel: Model<QuestionDocument>,
    @InjectModel(Exam.name)
    private readonly testExamModel: Model<ExamDocument>,
    @InjectModel(Exam.name, APPROVAL_PRODUCTION_CONNECTION_NAME)
    private readonly productionExamModel: Model<ExamDocument>,
    @InjectModel(ExamHistory.name)
    private readonly testExamHistoryModel: Model<ExamHistoryDocument>,
    @InjectModel(ExamHistory.name, APPROVAL_PRODUCTION_CONNECTION_NAME)
    private readonly productionExamHistoryModel: Model<ExamHistoryDocument>,
    private readonly normalizer: QuestionPayloadNormalizerService,
    private readonly targetMapRepository: ChangeTargetMapRepository,
    private readonly targetResolver: ApprovalTargetResolverService,
    private readonly productionTargetResolver: ApprovalProductionTargetResolverService,
    private readonly changeRequestRepository: ChangeRequestRepository,
    private readonly registry: ApprovalModuleRegistryService,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
  ) {}

  /**
   * Đăng ký handler question vào approval core khi module đã sẵn sàng.
   */
  onApplicationBootstrap(): void {
    this.registry.register(this);
  }

  /**
   * Ghi thay đổi câu hỏi lên DB test trước để người duyệt thấy dữ liệu thực tế.
   */
  async stage(context: ApprovalStageContext): Promise<ApprovalStageResult> {
    if (context.operation === ChangeOperation.CREATE) {
      return this.stageCreate(context);
    }
    if (context.operation === ChangeOperation.UPDATE) {
      return this.stageUpdate(context);
    }
    if (context.operation === ChangeOperation.DELETE) {
      return this.stageDelete(context);
    }

    throw new BadRequestException('Loại thao tác question không được hỗ trợ.');
  }

  /**
   * Apply request question sang production theo payload đã được chuẩn hóa lúc stage.
   */
  async apply(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalApplyResult> {
    if (changeRequest.operation === ChangeOperation.CREATE) {
      return this.applyCreate(changeRequest);
    }
    if (changeRequest.operation === ChangeOperation.UPDATE) {
      return this.applyUpdate(changeRequest);
    }
    if (changeRequest.operation === ChangeOperation.DELETE) {
      return this.applyDelete(changeRequest);
    }

    throw new BadRequestException('Loại thao tác question không được hỗ trợ.');
  }

  /**
   * Rollback DB test khi request bị từ chối để môi trường test quay về trạng thái trước khi stage.
   */
  async rollback(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalRollbackResult> {
    const testTargetId = String(changeRequest.staging?.testTargetId || '');
    if (!testTargetId) return { skipped: true, reason: 'missing_test_target' };

    if (changeRequest.operation === ChangeOperation.CREATE) {
      const deleted = await this.deleteDocument(this.testModel, testTargetId);
      await this.cleanupQuestionAudioAfterChange({
        beforeQuestion: changeRequest.preview?.after,
        afterQuestion: null,
        questionId: testTargetId,
      });
      return this.buildSnapshot(deleted);
    }

    if (changeRequest.operation === ChangeOperation.UPDATE) {
      if (this.isBulkTopicPayload(changeRequest.payload)) {
        return this.rollbackBulkTopicUpdate(changeRequest);
      }
      if (this.isBulkStatusPayload(changeRequest.payload)) {
        return this.rollbackBulkStatusUpdate(changeRequest);
      }
      if (this.isSyncExamHistoryPayload(changeRequest.payload)) {
        return {
          skipped: true,
          action: QUESTION_EXAM_HISTORY_SYNC_ACTION,
          reason: 'sync_exam_history_does_not_mutate_test_question',
        };
      }

      const before = changeRequest.preview?.before || null;
      const after = changeRequest.preview?.after || null;
      const restored = await this.restoreDocumentFromSnapshot(
        this.testModel,
        testTargetId,
        before,
      );
      await this.cleanupQuestionAudioAfterChange({
        beforeQuestion: after,
        afterQuestion: before,
        questionId: testTargetId,
      });
      return this.buildSnapshot(restored);
    }

    if (changeRequest.operation === ChangeOperation.DELETE) {
      if (this.isBulkDeletePayload(changeRequest.payload)) {
        return this.rollbackBulkDelete(changeRequest);
      }

      const restored = await this.recreateDocumentFromSnapshot(
        this.testModel,
        testTargetId,
        changeRequest.preview?.before || null,
      );
      return this.buildSnapshot(restored);
    }

    return { skipped: true, reason: 'unsupported_operation' };
  }

  private async stageCreate(
    context: ApprovalStageContext,
  ): Promise<ApprovalStageResult> {
    const payload = this.normalizePayloadForCreate(context);
    await this.ensureNoExactDuplicate(this.testModel, payload);
    const created = await this.testModel.create(payload);
    const after = this.buildSnapshot(created);

    return this.buildStageResult({
      operation: ChangeOperation.CREATE,
      testTargetId: String(created._id),
      before: null,
      after,
      payload,
    });
  }

  private async stageUpdate(
    context: ApprovalStageContext,
  ): Promise<ApprovalStageResult> {
    if (this.isBulkTopicPayload(context.payload)) {
      return this.stageBulkTopicUpdate(context);
    }
    if (this.isBulkStatusPayload(context.payload)) {
      return this.stageBulkStatusUpdate(context);
    }
    if (this.isSyncExamHistoryPayload(context.payload)) {
      return this.stageSyncExamHistories(context);
    }

    const targetId = await this.resolveTestQuestionTargetId(context);
    const current = await this.findDocumentOrThrow(this.testModel, targetId);
    const before = this.buildSnapshot(current);
    const payload = this.normalizePayloadForUpdate(context, before);
    await this.ensureNoExactDuplicate(this.testModel, payload, targetId);
    const updated = await this.updateDocument(this.testModel, targetId, payload);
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
    if (this.isBulkDeletePayload(context.payload)) {
      return this.stageBulkDelete(context);
    }

    const targetId = await this.resolveTestQuestionTargetId(context);
    await this.ensureQuestionIsNotUsed(this.testExamModel, targetId);
    const deleted = await this.deleteDocument(this.testModel, targetId);
    const before = this.buildSnapshot(deleted);

    return this.buildStageResult({
      operation: ChangeOperation.DELETE,
      testTargetId: targetId,
      before,
      after: null,
      payload: { deleted: true },
    });
  }

  private async applyCreate(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalApplyResult> {
    const payload = this.normalizePayloadForCreate(changeRequest);
    await this.ensureNoExactDuplicate(this.productionModel, payload);
    const created = await this.productionModel.create(payload);
    await this.saveTargetMap(changeRequest, created);
    return this.buildSnapshot(created);
  }

  private async applyUpdate(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalApplyResult> {
    if (this.isBulkTopicPayload(changeRequest.payload)) {
      return this.applyBulkTopicUpdate(changeRequest);
    }
    if (this.isBulkStatusPayload(changeRequest.payload)) {
      return this.applyBulkStatusUpdate(changeRequest);
    }
    if (this.isSyncExamHistoryPayload(changeRequest.payload)) {
      return this.applySyncExamHistories(changeRequest);
    }

    const productionId = await this.resolveProductionId(changeRequest);
    const current = await this.findDocumentOrThrow(
      this.productionModel,
      productionId,
    );
    const before = this.buildSnapshot(current);
    const payload = this.normalizePayloadForUpdate(changeRequest, before);
    await this.ensureNoExactDuplicate(this.productionModel, payload, productionId);
    const updated = await this.updateDocument(
      this.productionModel,
      productionId,
      payload,
    );
    const after = this.buildSnapshot(updated);
    await this.saveTargetMap(changeRequest, updated);
    await this.cleanupQuestionAudioAfterChange({
      beforeQuestion: before,
      afterQuestion: after,
      questionId: productionId,
    });
    return after;
  }

  private async applyDelete(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalApplyResult> {
    if (this.isBulkDeletePayload(changeRequest.payload)) {
      return this.applyBulkDelete(changeRequest);
    }

    const productionId = await this.resolveProductionId(changeRequest);
    await this.ensureQuestionIsNotUsed(this.productionExamModel, productionId);
    const deleted = await this.deleteDocument(this.productionModel, productionId);
    const before = this.buildSnapshot(deleted);
    await this.targetMapRepository.removeByProductionId(
      this.module,
      productionId,
    );
    await this.cleanupQuestionAudioAfterChange({
      beforeQuestion: before,
      afterQuestion: null,
      questionId: productionId,
    });
    return before;
  }

  private async stageBulkTopicUpdate(
    context: ApprovalStageContext,
  ): Promise<ApprovalStageResult> {
    const payload = context.payload || {};
    const questionIds = this.normalizeQuestionIds(payload.questionIds);
    const topicNumber = this.normalizeTopicNumber(payload.topicNumber);
    const questions = await this.findDocumentsByIdsOrThrow(
      this.testModel,
      questionIds,
    );
    const beforeItems = questions.map((question) => this.buildSnapshot(question));

    for (const question of questions) {
      this.normalizer.assertTopicAllowedForCategory(
        question.category as any,
        topicNumber,
      );
    }

    await this.testModel.bulkWrite(
      questionIds.map((questionId) => ({
        updateOne: {
          filter: { _id: new Types.ObjectId(questionId) },
          update: {
            $set: {
              topicNumber,
              ...(payload.lastEditedBy ? { lastEditedBy: payload.lastEditedBy } : {}),
            },
          },
        },
      })) as any[],
      { ordered: false },
    );

    const afterItems = (
      await this.findDocumentsByIdsOrThrow(this.testModel, questionIds)
    ).map((question) => this.buildSnapshot(question));

    return this.buildBulkStageResult({
      action: QUESTION_BULK_ACTIONS.UPDATE_TOPIC,
      label: 'cập nhật chuyên đề hàng loạt',
      beforeItems,
      afterItems,
      payload: {
        ...payload,
        action: QUESTION_BULK_ACTIONS.UPDATE_TOPIC,
        questionIds,
        sourceQuestionIds: questionIds,
        topicNumber,
      },
    });
  }

  private async stageBulkStatusUpdate(
    context: ApprovalStageContext,
  ): Promise<ApprovalStageResult> {
    const payload = context.payload || {};
    const questionIds = this.normalizeQuestionIds(payload.questionIds);
    const status = this.normalizeQuestionStatus(payload.status);
    const questions = await this.findDocumentsByIdsOrThrow(
      this.testModel,
      questionIds,
    );
    const beforeItems = questions.map((question) => this.buildSnapshot(question));

    await this.testModel.bulkWrite(
      questionIds.map((questionId) => ({
        updateOne: {
          filter: { _id: new Types.ObjectId(questionId) },
          update: {
            $set: {
              status,
              ...(payload.lastEditedBy ? { lastEditedBy: payload.lastEditedBy } : {}),
            },
          },
        },
      })) as any[],
      { ordered: false },
    );

    const afterItems = (
      await this.findDocumentsByIdsOrThrow(this.testModel, questionIds)
    ).map((question) => this.buildSnapshot(question));

    return this.buildBulkStageResult({
      action: QUESTION_BULK_ACTIONS.UPDATE_STATUS,
      label: 'cập nhật trạng thái hàng loạt',
      beforeItems,
      afterItems,
      payload: {
        ...payload,
        action: QUESTION_BULK_ACTIONS.UPDATE_STATUS,
        questionIds,
        sourceQuestionIds: questionIds,
        status,
      },
    });
  }

  private async stageBulkDelete(
    context: ApprovalStageContext,
  ): Promise<ApprovalStageResult> {
    const payload = context.payload || {};
    const questionIds = this.normalizeQuestionIds(payload.questionIds);
    const questions = await this.findDocumentsByIdsOrThrow(
      this.testModel,
      questionIds,
    );
    const topicNumber =
      payload.topicNumber === null || payload.topicNumber === undefined
        ? null
        : this.normalizeTopicNumber(payload.topicNumber);

    if (topicNumber !== null) {
      const mismatchedQuestion = questions.find(
        (question) => question.topicNumber !== topicNumber,
      );
      if (mismatchedQuestion) {
        throw new BadRequestException(
          'Danh sách xóa có câu hỏi không thuộc chuyên đề đã chọn.',
        );
      }
    }

    await this.ensureQuestionsAreNotUsed(this.testExamModel, questionIds);
    const beforeItems = questions.map((question) => this.buildSnapshot(question));
    await this.testModel
      .deleteMany({
        _id: { $in: questionIds.map((id) => new Types.ObjectId(id)) },
      })
      .exec();

    return this.buildBulkStageResult({
      action: QUESTION_BULK_ACTIONS.DELETE,
      label: 'xóa hàng loạt',
      beforeItems,
      afterItems: [],
      payload: {
        ...payload,
        action: QUESTION_BULK_ACTIONS.DELETE,
        questionIds,
        sourceQuestionIds: questionIds,
        topicNumber,
      },
    });
  }

  private async stageSyncExamHistories(
    context: ApprovalStageContext,
  ): Promise<ApprovalStageResult> {
    const targetId = this.requireObjectId(context.targetId);
    const question = await this.findDocumentOrThrow(this.testModel, targetId);
    const usage = await this.getExamHistoryUsageSummary(
      this.testExamHistoryModel,
      targetId,
      question,
    );
    if (usage.outdatedAnswerCount <= 0) {
      throw new ConflictException(
        'Dữ liệu lịch sử thi đã đồng bộ với câu hỏi hiện tại, không cần cập nhật lại.',
      );
    }

    return {
      testTargetId: targetId,
      targetLabel: this.buildTargetLabel(this.buildSnapshot(question)),
      summary: `Đồng bộ lịch sử thi cho ${this.buildTargetLabel(this.buildSnapshot(question))}`,
      preview: {
        before: usage,
        after: {
          ...usage,
          action: QUESTION_EXAM_HISTORY_SYNC_ACTION,
          expectedStatus: question.status,
        },
        changedFields: ['examHistories'],
      },
      stagedData: {
        ...usage,
        action: QUESTION_EXAM_HISTORY_SYNC_ACTION,
      },
      payload: {
        ...(context.payload || {}),
        action: QUESTION_EXAM_HISTORY_SYNC_ACTION,
        questionId: targetId,
        sourceQuestionIds: [targetId],
      },
    };
  }

  private async applyBulkTopicUpdate(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalApplyResult> {
    const payload = changeRequest.payload || {};
    const questionIds = this.normalizeQuestionIds(payload.questionIds);
    const productionIds = await this.resolveProductionIds(questionIds);
    const topicNumber = this.normalizeTopicNumber(payload.topicNumber);
    const questions = await this.findDocumentsByIdsOrThrow(
      this.productionModel,
      productionIds,
    );

    for (const question of questions) {
      this.normalizer.assertTopicAllowedForCategory(
        question.category as any,
        topicNumber,
      );
    }

    const modifiedCount = await this.applyBulkSet(this.productionModel, {
      questionIds: productionIds,
      set: {
        topicNumber,
        ...(payload.lastEditedBy ? { lastEditedBy: payload.lastEditedBy } : {}),
      },
    });

    return {
      action: QUESTION_BULK_ACTIONS.UPDATE_TOPIC,
      matched: productionIds.length,
      modified: modifiedCount,
      topicNumber,
    };
  }

  private async applyBulkStatusUpdate(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalApplyResult> {
    const payload = changeRequest.payload || {};
    const questionIds = this.normalizeQuestionIds(payload.questionIds);
    const productionIds = await this.resolveProductionIds(questionIds);
    await this.findDocumentsByIdsOrThrow(this.productionModel, productionIds);
    const status = this.normalizeQuestionStatus(payload.status);
    const modifiedCount = await this.applyBulkSet(this.productionModel, {
      questionIds: productionIds,
      set: {
        status,
        ...(payload.lastEditedBy ? { lastEditedBy: payload.lastEditedBy } : {}),
      },
    });

    return {
      action: QUESTION_BULK_ACTIONS.UPDATE_STATUS,
      matched: productionIds.length,
      modified: modifiedCount,
      status,
    };
  }

  private async applyBulkDelete(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalApplyResult> {
    const payload = changeRequest.payload || {};
    const questionIds = this.normalizeQuestionIds(payload.questionIds);
    const productionIds = await this.resolveProductionIds(questionIds);
    const questions = await this.findDocumentsByIdsOrThrow(
      this.productionModel,
      productionIds,
    );

    await this.ensureQuestionsAreNotUsed(this.productionExamModel, productionIds);
    const result = await this.productionModel
      .deleteMany({
        _id: { $in: productionIds.map((id) => new Types.ObjectId(id)) },
      })
      .exec();

    await Promise.allSettled(
      productionIds.map((productionId) =>
        this.targetMapRepository.removeByProductionId(this.module, productionId),
      ),
    );
    await Promise.allSettled(
      questions.map((question) =>
        this.cleanupQuestionAudioAfterChange({
          beforeQuestion: this.buildSnapshot(question),
          afterQuestion: null,
          questionId: String(question._id),
        }),
      ),
    );

    return {
      action: QUESTION_BULK_ACTIONS.DELETE,
      matched: productionIds.length,
      deleted: result.deletedCount ?? 0,
    };
  }

  private async applySyncExamHistories(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalApplyResult> {
    const productionId = await this.resolveProductionId(changeRequest);
    const question = await this.findDocumentOrThrow(
      this.productionModel,
      productionId,
    );
    return {
      action: QUESTION_EXAM_HISTORY_SYNC_ACTION,
      ...(await this.syncExamHistoriesForQuestion(
        this.productionExamHistoryModel,
        productionId,
        question,
      )),
    };
  }

  private async rollbackBulkTopicUpdate(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalRollbackResult> {
    const items = this.extractPreviewItems(changeRequest.preview?.before);
    await this.testModel.bulkWrite(
      items.map((item) => ({
        updateOne: {
          filter: { _id: new Types.ObjectId(String(item._id || item.id)) },
          update: {
            $set: { topicNumber: this.normalizeTopicNumber(item.topicNumber) },
          },
        },
      })) as any[],
      { ordered: false },
    );

    return {
      action: QUESTION_BULK_ACTIONS.UPDATE_TOPIC,
      restoredCount: items.length,
    };
  }

  private async rollbackBulkStatusUpdate(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalRollbackResult> {
    const items = this.extractPreviewItems(changeRequest.preview?.before);
    await this.testModel.bulkWrite(
      items.map((item) => ({
        updateOne: {
          filter: { _id: new Types.ObjectId(String(item._id || item.id)) },
          update: {
            $set: { status: this.normalizeQuestionStatus(item.status) },
          },
        },
      })) as any[],
      { ordered: false },
    );

    return {
      action: QUESTION_BULK_ACTIONS.UPDATE_STATUS,
      restoredCount: items.length,
    };
  }

  private async rollbackBulkDelete(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalRollbackResult> {
    const items = this.extractPreviewItems(changeRequest.preview?.before);
    await this.testModel.bulkWrite(
      items.map((item) => ({
        updateOne: {
          filter: { _id: new Types.ObjectId(String(item._id || item.id)) },
          update: { $set: this.extractPersistedFields(item) },
          upsert: true,
        },
      })) as any[],
      { ordered: false },
    );

    return {
      action: QUESTION_BULK_ACTIONS.DELETE,
      restoredCount: items.length,
    };
  }

  private buildBulkStageResult(input: {
    action: string;
    label: string;
    beforeItems: QuestionSnapshot[];
    afterItems: QuestionSnapshot[];
    payload: Record<string, unknown>;
  }): ApprovalStageResult {
    return {
      testTargetId: input.action,
      targetLabel: input.label,
      summary: `${input.label} ${input.beforeItems.length} câu hỏi`,
      preview: {
        before: { action: input.action, items: input.beforeItems },
        after: { action: input.action, items: input.afterItems },
        changedFields: ['items'],
      },
      stagedData: {
        action: input.action,
        totalTargets: input.beforeItems.length,
      },
      payload: input.payload,
    };
  }


  private normalizePayloadForCreate(
    context: Pick<ApprovalStageContext, 'payload' | 'category'> &
      Partial<Pick<ApprovalStageContext, 'requester'>> & {
        requestedBy?: ApprovalStageContext['requester'];
      },
  ): Partial<Question> {
    return this.normalizer.normalizeForSave(context.payload || {}, {
      category: context.category as any,
      requireFullPayload: true,
      editorInfo: this.buildEditorInfo(
        context.requester || context.requestedBy,
      ),
    });
  }

  private normalizePayloadForUpdate(
    context: Pick<ApprovalStageContext, 'payload' | 'category'> &
      Partial<Pick<ApprovalStageContext, 'requester'>> & {
        requestedBy?: ApprovalStageContext['requester'];
      },
    before: QuestionSnapshot,
  ): Partial<Question> {
    return this.normalizer.normalizeForSave(context.payload || {}, {
      category: (context.category || before.category) as any,
      fallback: before as Partial<Question>,
      requireFullPayload: true,
      requireBusinessChanges: true,
      editorInfo: this.buildEditorInfo(
        context.requester || context.requestedBy,
      ),
    });
  }

  private async ensureNoExactDuplicate(
    model: Model<QuestionDocument>,
    payload: Partial<Question>,
    excludeId?: string,
  ): Promise<void> {
    const incomingContentKey = this.normalizer.normalizeDuplicateText(
      payload.content,
    );
    const incomingOptionKey = this.normalizer.buildOptionCompareKey(
      payload.options as any[],
    );
    const query: Record<string, unknown> = {
      category: payload.category,
    };
    if (excludeId) query._id = { $ne: new Types.ObjectId(excludeId) };
    const candidates = await model.find(query).exec();
    const duplicate = candidates.find((candidate) => {
      const data = candidate.toObject();
      return (
        this.normalizer.normalizeDuplicateText(data.content) ===
          incomingContentKey &&
        this.normalizer.buildOptionCompareKey(data.options as any[]) ===
          incomingOptionKey
      );
    });

    if (duplicate) {
      throw new ConflictException('Câu hỏi đã tồn tại trong danh mục này.');
    }
  }

  private async resolveProductionId(
    changeRequest: ChangeRequestDocument,
  ): Promise<string> {
    const testTargetId = String(
      changeRequest.staging?.testTargetId || changeRequest.targetId || '',
    );

    return this.productionTargetResolver.resolveProductionTargetId({
      module: this.module,
      label: 'c?u h?i',
      targetId: changeRequest.targetId,
      testTargetId,
      sourceRequestId: changeRequest.requestId,
      findProductionById: (id) => this.findDocumentById(this.productionModel, id),
      findProductionByPayload: () =>
        this.findProductionQuestionIdByIdentity({
          category:
            changeRequest.preview?.after?.category ||
            changeRequest.preview?.before?.category,
          content:
            changeRequest.preview?.after?.content ||
            changeRequest.preview?.before?.content,
          options:
            changeRequest.preview?.after?.options ||
            changeRequest.preview?.before?.options,
        }),
    });
  }

  /**
   * Resolve ID câu hỏi trên DB test từ direct id, target map hoặc nội dung đáp án.
   */
  private async resolveTestQuestionTargetId(
    context: ApprovalStageContext,
  ): Promise<string> {
    const source = (context.payload || {}) as Record<string, unknown>;
    return this.targetResolver.resolveTestTargetId({
      module: this.module,
      targetId: this.requireObjectId(context.targetId),
      invalidIdMessage: 'ID câu hỏi không hợp lệ.',
      findTestById: (id) => this.findDocumentById(this.testModel, id),
      findProductionById: (id) => this.findDocumentById(this.productionModel, id),
      findTestByPayload: () =>
        this.findTestQuestionIdByIdentity({
          category: source.category || context.category,
          content: source.content,
          options: source.options,
        }),
      findTestByProduction: (productionQuestion) => {
        const snapshot = this.buildSnapshot(productionQuestion);
        return this.findTestQuestionIdByIdentity({
          category: snapshot.category,
          content: snapshot.content,
          options: snapshot.options,
        });
      },
    });
  }

  private async saveTargetMap(
    changeRequest: ChangeRequestDocument,
    document: QuestionDocument,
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
    testTargetId: string;
    before: QuestionSnapshot | null;
    after: QuestionSnapshot | null;
    payload: Record<string, unknown> | Partial<Question>;
  }): ApprovalStageResult {
    return {
      testTargetId: input.testTargetId,
      targetLabel: this.buildTargetLabel(input.after || input.before),
      summary: `${input.operation} câu hỏi ${this.buildTargetLabel(input.after || input.before)}`,
      preview: {
        before: input.before,
        after: input.after,
        changedFields: this.getChangedFields(input.before, input.after),
      },
      stagedData: input.after,
      payload: input.payload as Record<string, unknown>,
    };
  }

  private isBulkTopicPayload(payload: unknown): boolean {
    return this.getPayloadAction(payload) === QUESTION_BULK_ACTIONS.UPDATE_TOPIC;
  }

  private isBulkStatusPayload(payload: unknown): boolean {
    return this.getPayloadAction(payload) === QUESTION_BULK_ACTIONS.UPDATE_STATUS;
  }

  private isBulkDeletePayload(payload: unknown): boolean {
    return this.getPayloadAction(payload) === QUESTION_BULK_ACTIONS.DELETE;
  }

  private isSyncExamHistoryPayload(payload: unknown): boolean {
    return (
      this.getPayloadAction(payload) === QUESTION_EXAM_HISTORY_SYNC_ACTION
    );
  }

  private getPayloadAction(payload: unknown): string {
    return String((payload as Record<string, unknown>)?.action || '').trim();
  }

  private normalizeQuestionIds(value: unknown): string[] {
    const questionIds = Array.from(
      new Set(
        (Array.isArray(value) ? value : [])
          .map((item) => String(item || '').trim())
          .filter(Boolean),
      ),
    );

    if (!questionIds.length) {
      throw new BadRequestException('Vui lòng chọn ít nhất một câu hỏi.');
    }
    for (const questionId of questionIds) {
      this.requireObjectId(questionId);
    }

    return questionIds;
  }

  private normalizeTopicNumber(value: unknown): number {
    const topicNumber = Number(value);
    if (!Number.isInteger(topicNumber) || topicNumber < 1 || topicNumber > 14) {
      throw new BadRequestException('Chuyên đề câu hỏi không hợp lệ.');
    }
    return topicNumber;
  }

  private normalizeQuestionStatus(value: unknown): QuestionStatus {
    if (!Object.values(QuestionStatus).includes(value as QuestionStatus)) {
      throw new BadRequestException('Trạng thái câu hỏi không hợp lệ.');
    }
    return value as QuestionStatus;
  }

  private async findDocumentsByIdsOrThrow(
    model: Model<QuestionDocument>,
    questionIds: string[],
  ): Promise<QuestionDocument[]> {
    const documents = await model
      .find({ _id: { $in: questionIds.map((id) => new Types.ObjectId(id)) } })
      .exec();
    if (documents.length !== questionIds.length) {
      throw new NotFoundException(
        'Một hoặc nhiều câu hỏi không tồn tại trong hệ thống.',
      );
    }

    return documents;
  }

  private async applyBulkSet(
    model: Model<QuestionDocument>,
    input: { questionIds: string[]; set: Record<string, unknown> },
  ): Promise<number> {
    const result = await model
      .updateMany(
        { _id: { $in: input.questionIds.map((id) => new Types.ObjectId(id)) } },
        { $set: input.set },
      )
      .exec();

    return result.modifiedCount ?? 0;
  }

  private async resolveProductionIds(testQuestionIds: string[]): Promise<string[]> {
    const productionIds: string[] = [];
    for (const testQuestionId of testQuestionIds) {
      productionIds.push(
        await this.resolveProductionIdFromTestQuestionId(testQuestionId),
      );
    }
    return productionIds;
  }

  private async resolveProductionIdFromTestQuestionId(
    testQuestionId: string,
  ): Promise<string> {
    if (await this.existsById(this.productionModel, testQuestionId)) {
      return testQuestionId;
    }

    const mappedId = await this.targetMapRepository.findProductionId(
      this.module,
      testQuestionId,
    );
    if (await this.existsById(this.productionModel, mappedId)) {
      return mappedId;
    }

    const appliedRequest =
      await this.changeRequestRepository.findLatestCreateRequestByTarget({
        module: this.module,
        targetId: testQuestionId,
        statuses: [ChangeStatus.APPLIED],
      });
    const appliedId = String(
      appliedRequest?.apply?.applyResult?._id ||
        appliedRequest?.apply?.applyResult?.id ||
        '',
    );
    if (await this.existsById(this.productionModel, appliedId)) {
      return appliedId;
    }

    throw new ConflictException(
      `Câu hỏi ${testQuestionId} chưa có bản ghi production tương ứng.`,
    );
  }

  private async ensureQuestionsAreNotUsed(
    examModel: Model<ExamDocument>,
    questionIds: string[],
  ): Promise<void> {
    const usedCount = await examModel.countDocuments({
      'questions.questionId': {
        $in: questionIds.map((questionId) => new Types.ObjectId(questionId)),
      },
    });
    if (usedCount > 0) {
      throw new ConflictException(
        'Có câu hỏi đang được sử dụng trong bộ đề, không thể xóa.',
      );
    }
  }

  private async getExamHistoryUsageSummary(
    model: Model<ExamHistoryDocument>,
    questionId: string,
    question: QuestionDocument,
  ) {
    const snapshot = this.buildExamHistoryQuestionSnapshot(question);
    const questionIdCandidates = this.buildQuestionIdCandidates(questionId);
    const questionIdSet = new Set(questionIdCandidates.map((item) => String(item)));
    const histories = await model
      .find({ 'answers.questionId': { $in: questionIdCandidates } })
      .select(
        '_id answers.questionId answers.questionSnapshot answers.questionStatus',
      )
      .lean()
      .exec();

    let answerUsageCount = 0;
    let outdatedAnswerCount = 0;
    for (const history of histories as any[]) {
      for (const answer of history.answers || []) {
        if (!questionIdSet.has(String(answer.questionId))) continue;
        answerUsageCount += 1;
        if (
          JSON.stringify(answer.questionSnapshot || null) !==
            JSON.stringify(snapshot.questionSnapshot) ||
          String(answer.questionStatus || '') !== snapshot.questionStatus
        ) {
          outdatedAnswerCount += 1;
        }
      }
    }

    return {
      action: QUESTION_EXAM_HISTORY_SYNC_ACTION,
      questionId,
      historyCount: histories.length,
      answerUsageCount,
      outdatedAnswerCount,
    };
  }

  private async syncExamHistoriesForQuestion(
    model: Model<ExamHistoryDocument>,
    questionId: string,
    question: QuestionDocument,
  ) {
    const snapshot = this.buildExamHistoryQuestionSnapshot(question);
    const questionIdCandidates = this.buildQuestionIdCandidates(questionId);
    const result = await model
      .updateMany(
        { 'answers.questionId': { $in: questionIdCandidates } },
        {
          $set: {
            'answers.$[answer].questionSnapshot': snapshot.questionSnapshot,
            'answers.$[answer].questionStatus': snapshot.questionStatus,
          },
        },
        {
          arrayFilters: [
            { 'answer.questionId': { $in: questionIdCandidates } },
          ],
        },
      )
      .exec();

    return {
      questionId,
      matchedHistories: result.matchedCount ?? 0,
      modifiedHistories: result.modifiedCount ?? 0,
    };
  }

  private buildExamHistoryQuestionSnapshot(question: QuestionDocument) {
    return {
      questionSnapshot: {
        content: question.content,
        audioKey: question.audioKey || '',
        options: (question.options || []).map((option) => ({
          key: option.key,
          text: option.text,
          isCorrect: Boolean(option.isCorrect),
          audioKey: option.audioKey || '',
        })),
        explanation: question.explanation || '',
      },
      questionStatus: question.status,
    };
  }

  private buildQuestionIdCandidates(questionId: string) {
    const candidates: Array<string | Types.ObjectId> = [questionId];
    if (Types.ObjectId.isValid(questionId)) {
      candidates.push(new Types.ObjectId(questionId));
    }
    return candidates;
  }

  private extractPreviewItems(value: unknown): QuestionSnapshot[] {
    const items = (value as { items?: QuestionSnapshot[] })?.items;
    if (!Array.isArray(items) || !items.length) {
      throw new ConflictException('Thiếu snapshot rollback cho thao tác bulk.');
    }
    return items;
  }

  private async findDocumentOrThrow(
    model: Model<QuestionDocument>,
    id: string,
  ): Promise<QuestionDocument> {
    const document = await this.findDocumentById(model, id);
    if (!document) throw new NotFoundException('Không tìm thấy câu hỏi.');
    return document;
  }

  private async findDocumentById(
    model: Model<QuestionDocument>,
    id: string,
  ): Promise<QuestionDocument | null> {
    return Types.ObjectId.isValid(id) ? model.findById(id).exec() : null;
  }

  /**
   * Tìm câu hỏi test theo category, content và options khi chưa có target map.
   */
  private async findTestQuestionIdByIdentity(input: {
    category: unknown;
    content: unknown;
    options: unknown;
  }): Promise<string> {
    return this.findQuestionIdByIdentity(this.testModel, input);
  }

  /**
   * Tìm câu hỏi production theo category, content và options khi dữ liệu cũ chưa có target map.
   */
  private async findProductionQuestionIdByIdentity(input: {
    category: unknown;
    content: unknown;
    options: unknown;
  }): Promise<string> {
    return this.findQuestionIdByIdentity(this.productionModel, input);
  }

  /**
   * So khớp câu hỏi bằng khóa nội dung và đáp án để fallback an toàn giữa test/production.
   */
  private async findQuestionIdByIdentity(
    model: Model<QuestionDocument>,
    input: {
      category: unknown;
      content: unknown;
      options: unknown;
    },
  ): Promise<string> {
    const category = String(input.category || '').trim();
    if (!category || !Array.isArray(input.options)) return '';

    const contentKey = this.normalizer.normalizeDuplicateText(input.content);
    const optionKey = this.normalizer.buildOptionCompareKey(input.options as any[]);
    if (!contentKey || !optionKey) return '';

    const candidates = await this.testModel.find({ category }).exec();
    const matched = candidates.find((candidate) => {
      const data = candidate.toObject();
      return (
        this.normalizer.normalizeDuplicateText(data.content) === contentKey &&
        this.normalizer.buildOptionCompareKey(data.options as any[]) === optionKey
      );
    });

    return String(matched?._id || '');
  }

  private async updateDocument(
    model: Model<QuestionDocument>,
    id: string,
    payload: Partial<Question>,
  ): Promise<QuestionDocument> {
    const updated = await model.findByIdAndUpdate(id, payload, { new: true }).exec();
    if (!updated) throw new NotFoundException('Không tìm thấy câu hỏi.');
    return updated;
  }

  private async deleteDocument(
    model: Model<QuestionDocument>,
    id: string,
  ): Promise<QuestionDocument> {
    const deleted = await model.findByIdAndDelete(id).exec();
    if (!deleted) throw new NotFoundException('Không tìm thấy câu hỏi.');
    return deleted;
  }

  private async restoreDocumentFromSnapshot(
    model: Model<QuestionDocument>,
    id: string,
    snapshot: QuestionSnapshot | null,
  ): Promise<QuestionDocument> {
    const data = this.extractPersistedFields(snapshot);
    const restored = await model.findByIdAndUpdate(id, data, { new: true }).exec();
    if (!restored) throw new NotFoundException('Không tìm thấy câu hỏi.');
    return restored;
  }

  private async recreateDocumentFromSnapshot(
    model: Model<QuestionDocument>,
    id: string,
    snapshot: QuestionSnapshot | null,
  ): Promise<QuestionDocument> {
    const data = this.extractPersistedFields(snapshot);
    const existing = await model.findById(id).exec();
    if (existing) return existing;
    return model.create({ ...data, _id: new Types.ObjectId(id) });
  }

  private extractPersistedFields(
    snapshot: QuestionSnapshot | null,
  ): Partial<Question> {
    if (!snapshot) throw new BadRequestException('Thiếu snapshot rollback.');
    const { id, _id, createdAt, updatedAt, ...data } = snapshot;
    void id;
    void _id;
    void createdAt;
    void updatedAt;
    return data as Partial<Question>;
  }

  private buildSnapshot(document: QuestionDocument | Record<string, unknown>) {
    const data =
      typeof (document as QuestionDocument).toObject === 'function'
        ? (document as QuestionDocument).toObject({ virtuals: true })
        : document;

    return {
      ...data,
      id: String((data as any).id || (data as any)._id || ''),
      _id: String((data as any)._id || (data as any).id || ''),
    };
  }

  private async existsById(
    model: Model<QuestionDocument>,
    id: string,
  ): Promise<boolean> {
    return Types.ObjectId.isValid(id)
      ? Boolean(await model.exists({ _id: new Types.ObjectId(id) }))
      : false;
  }

  private async ensureQuestionIsNotUsed(
    examModel: Model<ExamDocument>,
    questionId: string,
  ): Promise<void> {
    const usedCount = await examModel.countDocuments({
      'questions.questionId': new Types.ObjectId(questionId),
    });
    if (usedCount > 0) {
      throw new ConflictException(
        'Câu hỏi đang được sử dụng trong bộ đề, không thể xóa.',
      );
    }
  }

  private requireObjectId(value: unknown): string {
    const id = String(value || '').trim();
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Không tìm thấy câu hỏi.');
    }
    return id;
  }

  private buildTargetLabel(snapshot: QuestionSnapshot | null): string {
    const content = String(snapshot?.content || '').replace(/\s+/g, ' ').trim();
    if (!content) return 'câu hỏi';
    return content.length > 80 ? `${content.slice(0, 77)}...` : content;
  }

  private getChangedFields(
    before: QuestionSnapshot | null,
    after: QuestionSnapshot | null,
  ): string[] {
    if (!before || !after) return [];
    const ignoredFields = new Set(['_id', 'id', 'createdAt', 'updatedAt']);
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    return Array.from(keys)
      .filter((key) => !ignoredFields.has(key))
      .filter(
        (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]),
      );
  }

  private buildEditorInfo(actor?: ApprovalStageContext['requester']) {
    if (!actor) return null;
    return {
      id: String(actor.id || ''),
      username: String(actor.username || ''),
      displayName: String(actor.displayName || actor.username || ''),
    };
  }

  private async cleanupQuestionAudioAfterChange(input: {
    beforeQuestion: any | null;
    afterQuestion: any | null;
    questionId: string;
  }): Promise<void> {
    const beforeKeys = this.normalizer.collectAudioKeys(input.beforeQuestion);
    const afterKeys = this.normalizer.collectAudioKeys(input.afterQuestion);
    const obsoleteKeys = [...beforeKeys].filter((key) => !afterKeys.has(key));
    const orphanKeys = await this.findOrphanQuestionAudioKeys(
      input.questionId,
      afterKeys,
    );

    await Promise.allSettled(
      Array.from(new Set([...obsoleteKeys, ...orphanKeys])).map((key) =>
        this.storageService.deleteFileByKey(key),
      ),
    );
  }

  private async findOrphanQuestionAudioKeys(
    questionId: string,
    keepKeys: Set<string>,
  ): Promise<string[]> {
    if (!questionId) return [];
    try {
      const keys = await this.storageService.listKeysByPrefix(
        `voices/questions/${questionId}`,
      );
      return keys.filter((key) => !keepKeys.has(key));
    } catch {
      return [];
    }
  }
}
