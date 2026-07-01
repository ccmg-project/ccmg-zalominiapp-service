import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { decodeTextWithAnnotationMarkup } from '../../../common/utils/annotation-markup.util';
import {
  escapeRegex,
  normalizeQuestionContent,
  sanitizeId,
} from '../../../common/utils/text-sanitizer.util';
import {
  Exam,
  ExamCategory,
  ExamDocument,
  ExamStatus,
} from '../../exams/schemas/exam.schema';
import { ExamCompositionRuleService } from '../../exams/services/exam-composition-rule.service';
import {
  Question,
  QuestionDocument,
  QuestionStatus,
  QuestionLanguage,
} from '../../questions/schemas/question.schema';
import { QuestionPayloadNormalizerService } from '../../questions/services/question-payload-normalizer.service';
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
import { ChangeRequestRepository } from '../repositories/change-request.repository';
import { ChangeTargetMapRepository } from '../repositories/change-target-map.repository';
import { ChangeRequestDocument } from '../schemas/change-request.schema';

type ExamQuestionPayload = { order: number; questionId: string };
type ExamPayload = {
  name: string;
  category: ExamCategory;
  time: number;
  status: ExamStatus;
  questions: ExamQuestionPayload[];
};
type ExamSnapshot = Record<string, unknown>;

@Injectable()
export class ExamApprovalHandler
  implements ApprovalHandler, OnApplicationBootstrap
{
  readonly module = ChangeModule.EXAM;

  constructor(
    @InjectModel(Exam.name)
    private readonly testExamModel: Model<ExamDocument>,
    @InjectModel(Exam.name, APPROVAL_PRODUCTION_CONNECTION_NAME)
    private readonly productionExamModel: Model<ExamDocument>,
    @InjectModel(Question.name)
    private readonly testQuestionModel: Model<QuestionDocument>,
    @InjectModel(Question.name, APPROVAL_PRODUCTION_CONNECTION_NAME)
    private readonly productionQuestionModel: Model<QuestionDocument>,
    private readonly compositionRuleService: ExamCompositionRuleService,
    private readonly questionNormalizer: QuestionPayloadNormalizerService,
    private readonly targetMapRepository: ChangeTargetMapRepository,
    private readonly targetResolver: ApprovalTargetResolverService,
    private readonly productionTargetResolver: ApprovalProductionTargetResolverService,
    private readonly changeRequestRepository: ChangeRequestRepository,
    private readonly registry: ApprovalModuleRegistryService,
  ) {}

  /**
   * Đăng ký handler exam vào approval core khi toàn bộ dependency đã sẵn sàng.
   */
  onApplicationBootstrap(): void {
    this.registry.register(this);
  }

  /**
   * Stage thay đổi bộ đề trên DB test để người duyệt xem đúng dữ liệu sẽ áp dụng.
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

    throw new BadRequestException('Loại thao tác bộ đề không được hỗ trợ.');
  }

  /**
   * Apply thay đổi bộ đề sang production, đồng thời map danh sách câu hỏi test sang production.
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

    throw new BadRequestException('Loại thao tác bộ đề không được hỗ trợ.');
  }

  /**
   * Rollback DB test khi request bị từ chối để dữ liệu quản trị quay về trạng thái trước stage.
   */
  async rollback(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalRollbackResult> {
    const testTargetId = sanitizeId(
      changeRequest.staging?.testTargetId || changeRequest.targetId,
    );
    if (!testTargetId) return { skipped: true, reason: 'missing_test_target' };

    if (changeRequest.operation === ChangeOperation.CREATE) {
      const deleted = await this.deleteExam(this.testExamModel, testTargetId);
      return this.buildSnapshot(deleted);
    }

    if (changeRequest.operation === ChangeOperation.UPDATE) {
      const restored = await this.restoreExamFromSnapshot(
        this.testExamModel,
        testTargetId,
        changeRequest.preview?.before || null,
      );
      return this.buildSnapshot(restored);
    }

    if (changeRequest.operation === ChangeOperation.DELETE) {
      const restored = await this.recreateExamFromSnapshot(
        this.testExamModel,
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
    const payload = await this.normalizePayloadForTest(context);
    await this.ensureUniqueExamName(this.testExamModel, payload);
    const created = await this.testExamModel.create(
      this.toPersistedPayload(payload),
    );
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
    const targetId = await this.resolveTestExamTargetId(context);
    const current = await this.findExamOrThrow(this.testExamModel, targetId);
    const before = this.buildSnapshot(current);
    const payload = await this.normalizePayloadForTest(context, before);
    await this.ensureUniqueExamName(this.testExamModel, payload, targetId);
    const updated = await this.updateExam(this.testExamModel, targetId, payload);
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
    const targetId = await this.resolveTestExamTargetId(context);
    const deleted = await this.deleteExam(this.testExamModel, targetId);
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
    const payload = await this.normalizePayloadForProduction(changeRequest);
    await this.ensureUniqueExamName(this.productionExamModel, payload);
    const created = await this.productionExamModel.create(
      this.toPersistedPayload(payload),
    );
    await this.saveTargetMap(changeRequest, created);
    return this.buildSnapshot(created);
  }

  private async applyUpdate(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalApplyResult> {
    const productionId = await this.resolveExamProductionId(changeRequest);
    const current = await this.findExamOrThrow(
      this.productionExamModel,
      productionId,
    );
    const before = this.buildSnapshot(current);
    const payload = await this.normalizePayloadForProduction(
      changeRequest,
      before,
    );
    await this.ensureUniqueExamName(
      this.productionExamModel,
      payload,
      productionId,
    );
    const updated = await this.updateExam(
      this.productionExamModel,
      productionId,
      payload,
    );
    await this.saveTargetMap(changeRequest, updated);
    return this.buildSnapshot(updated);
  }

  private async applyDelete(
    changeRequest: ChangeRequestDocument,
  ): Promise<ApprovalApplyResult> {
    const productionId = await this.resolveExamProductionId(changeRequest);
    const deleted = await this.deleteExam(this.productionExamModel, productionId);
    await this.targetMapRepository.removeByProductionId(
      this.module,
      productionId,
    );
    return this.buildSnapshot(deleted);
  }

  /**
   * Chuẩn hóa và kiểm tra payload trên DB test bằng rule hiện hành của bộ đề trắc nghiệm.
   */
  private async normalizePayloadForTest(
    context: ApprovalStageContext | ChangeRequestDocument,
    fallback?: ExamSnapshot | null,
  ): Promise<ExamPayload> {
    const source = (context.payload || {}) as Record<string, unknown>;
    const category = this.normalizeCategory(
      context.category || source.category || fallback?.category,
    );
    const payload = this.normalizeExamPayload(source, category, fallback);
    await this.validateQuestionsForExam(this.testQuestionModel, payload);
    return payload;
  }

  /**
   * Chuẩn hóa payload production và resolve questionId từ DB test sang DB production.
   */
  private async normalizePayloadForProduction(
    changeRequest: ChangeRequestDocument,
    fallback?: ExamSnapshot | null,
  ): Promise<ExamPayload> {
    const payload = await this.normalizePayloadForTest(changeRequest, fallback);
    const mappedQuestions: ExamQuestionPayload[] = [];

    for (const question of payload.questions) {
      mappedQuestions.push({
        order: question.order,
        questionId: await this.resolveQuestionProductionId(
          question.questionId,
          payload.category,
        ),
      });
    }

    const productionPayload = { ...payload, questions: mappedQuestions };
    await this.validateQuestionsForExam(
      this.productionQuestionModel,
      productionPayload,
    );
    return productionPayload;
  }

  private normalizeExamPayload(
    payload: Record<string, unknown>,
    category: ExamCategory,
    fallback?: ExamSnapshot | null,
  ): ExamPayload {
    const source = payload || {};
    const name = this.normalizeName(source.name ?? fallback?.name);
    const time = Number(source.time ?? fallback?.time);
    const status = this.normalizeStatus(source.status ?? fallback?.status);
    const questions = this.normalizeQuestionInputs(
      source.questions ?? fallback?.questions,
    );

    if (!Number.isInteger(time) || time < 1 || time > 10080) {
      throw new BadRequestException('Thời gian làm bài phải từ 1 đến 10080 phút.');
    }

    return { name, category, time, status, questions };
  }

  private async validateQuestionsForExam(
    model: Model<QuestionDocument>,
    payload: ExamPayload,
  ): Promise<void> {
    const questionIds = payload.questions.map((question) => question.questionId);
    const documents = await model
      .find({
        _id: {
          $in: questionIds.map((questionId) => new Types.ObjectId(questionId)),
        },
        category: payload.category,
      })
      .lean()
      .exec();

    if (documents.length !== questionIds.length) {
      throw new BadRequestException(
        'Danh sách câu hỏi có phần tử không tồn tại hoặc sai danh mục.',
      );
    }

    const questionMap = new Map(
      documents.map((question: any) => [sanitizeId(question._id), question]),
    );
    const duplicateKeys = new Set<string>();
    const topicNumbers: number[] = [];

    for (const item of payload.questions) {
      const question = questionMap.get(item.questionId);
      if (!question) continue;

      this.validateMultipleChoiceQuestion(question, payload.category);
      topicNumbers.push(Number(question.topicNumber));

      const contentKey = this.buildContentKey(question.content);
      const optionKey = this.questionNormalizer.buildOptionCompareKey(
        question.options as any[],
      );
      const duplicateKey = `${contentKey}|${optionKey}`;
      if (contentKey && duplicateKeys.has(duplicateKey)) {
        throw new BadRequestException(
          'Danh sách câu hỏi chứa nội dung và đáp án trùng nhau sau khi chuẩn hóa.',
        );
      }
      if (contentKey) duplicateKeys.add(duplicateKey);
    }

    this.compositionRuleService.validateMultipleChoiceComposition(
      payload.category,
      topicNumbers,
    );
  }

  private validateMultipleChoiceQuestion(
    question: any,
    category: ExamCategory,
  ): void {
    if (question.status !== QuestionStatus.ACTIVE) {
      throw new BadRequestException(
        'Danh sách câu hỏi có phần tử đang inactive/outDate, không thể tạo hoặc cập nhật bộ đề.',
      );
    }

    const topicNumber = Number(question.topicNumber);
    if (!Number.isInteger(topicNumber)) {
      throw new BadRequestException(
        'Danh sách câu hỏi có phần tử chưa gán chuyên đề.',
      );
    }

    const rule = this.compositionRuleService.getRule(category);
    if (!rule.allowedTopics.includes(topicNumber)) {
      throw new BadRequestException(
        `Câu hỏi thuộc chuyên đề ${topicNumber} không phù hợp với danh mục ${category}.`,
      );
    }
  }

  private normalizeQuestionInputs(value: unknown): ExamQuestionPayload[] {
    const sourceQuestions = Array.isArray(value) ? value : [];
    if (sourceQuestions.length === 0) {
      throw new BadRequestException('Danh sách câu hỏi phải có ít nhất một phần tử.');
    }

    const seenIds = new Set<string>();
    return sourceQuestions.map((rawQuestion, index) => {
      const item = rawQuestion as Record<string, unknown>;
      const questionId = this.requireObjectId(
        item.questionId,
        'Danh sách câu hỏi có ID không hợp lệ.',
      );
      if (seenIds.has(questionId)) {
        throw new BadRequestException(
          'Danh sách câu hỏi chứa phần tử trùng ID.',
        );
      }
      seenIds.add(questionId);

      const order = Number(item.order ?? index + 1);
      if (!Number.isInteger(order) || order < 1) {
        throw new BadRequestException(
          'Thứ tự câu hỏi trong bộ đề phải là số nguyên dương.',
        );
      }

      return { order, questionId };
    });
  }

  /**
   * Resolve questionId theo thứ tự an toàn: ID production trực tiếp, target map, request CREATE đã apply, rồi so trùng nội dung.
   */
  private async resolveQuestionProductionId(
    testQuestionId: string,
    category: ExamCategory,
  ): Promise<string> {
    if (await this.questionExists(this.productionQuestionModel, testQuestionId, category)) {
      return testQuestionId;
    }

    const mappedId = await this.targetMapRepository.findProductionId(
      ChangeModule.QUESTION,
      testQuestionId,
    );
    if (await this.questionExists(this.productionQuestionModel, mappedId, category)) {
      return mappedId;
    }

    const appliedRequest =
      await this.changeRequestRepository.findLatestCreateRequestByTarget({
        module: ChangeModule.QUESTION,
        targetId: testQuestionId,
        statuses: [ChangeStatus.APPLIED],
      });
    const appliedId = sanitizeId(
      appliedRequest?.apply?.applyResult?._id ||
        appliedRequest?.apply?.applyResult?.id,
    );
    if (await this.questionExists(this.productionQuestionModel, appliedId, category)) {
      return appliedId;
    }

    await this.ensureQuestionCreateRequestIsNotBlocking(testQuestionId);
    const fallbackId = await this.findProductionQuestionByComparableContent(
      testQuestionId,
      category,
    );
    if (fallbackId) return fallbackId;

    throw new ConflictException(
      'Câu hỏi trong bộ đề chưa có bản ghi production tương ứng.',
    );
  }

  private async ensureQuestionCreateRequestIsNotBlocking(
    testQuestionId: string,
  ): Promise<void> {
    const blocking =
      await this.changeRequestRepository.findLatestCreateRequestByTarget({
        module: ChangeModule.QUESTION,
        targetId: testQuestionId,
        statuses: [
          ChangeStatus.PENDING,
          ChangeStatus.APPROVED,
          ChangeStatus.FAILED,
        ],
      });
    if (blocking) {
      throw new ConflictException(
        `Câu hỏi ${testQuestionId} đang có request tạo production chưa hoàn tất: ${blocking.requestId}.`,
      );
    }

    const rejected =
      await this.changeRequestRepository.findLatestCreateRequestByTarget({
        module: ChangeModule.QUESTION,
        targetId: testQuestionId,
        statuses: [ChangeStatus.REJECTED],
      });
    if (rejected) {
      throw new ConflictException(
        `Câu hỏi ${testQuestionId} đã bị từ chối tạo production: ${rejected.requestId}.`,
      );
    }
  }

  private async findProductionQuestionByComparableContent(
    testQuestionId: string,
    category: ExamCategory,
  ): Promise<string> {
    const testQuestion = await this.testQuestionModel
      .findOne({ _id: new Types.ObjectId(testQuestionId), category })
      .lean()
      .exec();
    if (!testQuestion) return '';

    const testViTrans = testQuestion.translations?.get?.(QuestionLanguage.VI) || (testQuestion.translations as any)?.vi || (testQuestion.translations as any)?.[QuestionLanguage.VI] || (testQuestion.translations as any)?.['vi'];
    const contentKey = this.buildContentKey(testViTrans?.content);
    const optionKey = this.questionNormalizer.buildOptionCompareKey(
      testViTrans?.answers as any[],
    );
    const candidates = await this.productionQuestionModel
      .find({ category })
      .lean()
      .exec();

    const matched = candidates.find((candidate: any) => {
      const candidateViTrans = candidate.translations?.get?.(QuestionLanguage.VI) || (candidate.translations as any)?.vi || (candidate.translations as any)?.[QuestionLanguage.VI] || (candidate.translations as any)?.['vi'];
      return (
        this.buildContentKey(candidateViTrans?.content) === contentKey &&
        this.questionNormalizer.buildOptionCompareKey(candidateViTrans?.answers) ===
          optionKey
      );
    });

    return sanitizeId(matched?._id);
  }

  private async ensureUniqueExamName(
    model: Model<ExamDocument>,
    payload: ExamPayload,
    excludeId = '',
  ): Promise<void> {
    const filter: Record<string, unknown> = {
      category: payload.category,
      name: { $regex: this.buildFlexibleNameRegex(payload.name) },
    };
    if (excludeId) {
      filter._id = { $ne: new Types.ObjectId(excludeId) };
    }

    if (await model.exists(filter)) {
      throw new ConflictException('Tên bộ đề đã tồn tại trong danh mục này.');
    }
  }

  private async resolveExamProductionId(
    changeRequest: ChangeRequestDocument,
  ): Promise<string> {
    const testTargetId = sanitizeId(
      changeRequest.staging?.testTargetId || changeRequest.targetId,
    );

    return this.productionTargetResolver.resolveProductionTargetId({
      module: this.module,
      label: 'b? ??',
      targetId: changeRequest.targetId,
      testTargetId,
      sourceRequestId: changeRequest.requestId,
      findProductionById: (id) => this.findExamById(this.productionExamModel, id),
      findProductionByPayload: () =>
        this.findTestExamIdByIdentity(
          changeRequest.preview?.after?.category ||
            changeRequest.preview?.before?.category,
          changeRequest.preview?.after?.name ||
            changeRequest.preview?.before?.name,
          this.productionExamModel,
        ),
    });
  }

  /**
   * Resolve ID bộ đề trên DB test từ direct id, target map hoặc cặp category + name.
   */
  private async resolveTestExamTargetId(
    context: ApprovalStageContext,
  ): Promise<string> {
    const source = (context.payload || {}) as Record<string, unknown>;
    return this.targetResolver.resolveTestTargetId({
      module: ChangeModule.EXAM,
      targetId: this.requireObjectId(context.targetId, 'ID bộ đề không hợp lệ.'),
      invalidIdMessage: 'ID bộ đề không hợp lệ.',
      findTestById: (id) => this.findExamById(this.testExamModel, id),
      findProductionById: (id) => this.findExamById(this.productionExamModel, id),
      findTestByPayload: () =>
        this.findTestExamIdByIdentity(
          source.category || context.category,
          source.name,
        ),
      findTestByProduction: (productionExam) => {
        const snapshot = this.buildSnapshot(productionExam);
        return this.findTestExamIdByIdentity(snapshot.category, snapshot.name);
      },
    });
  }

  private async findExamById(
    model: Model<ExamDocument>,
    id: string,
  ): Promise<ExamDocument | null> {
    return Types.ObjectId.isValid(id) ? model.findById(id).exec() : null;
  }

  private async findTestExamIdByIdentity(
    category: unknown,
    name: unknown,
    model: Model<ExamDocument> = this.testExamModel,
  ): Promise<string> {
    const normalizedName = normalizeQuestionContent(name);
    const normalizedCategory = sanitizeId(category);
    if (!normalizedName || !normalizedCategory) return '';

    const found = await model
      .findOne({
        category: normalizedCategory,
        name: { $regex: this.buildFlexibleNameRegex(normalizedName) },
      })
      .sort({ updatedAt: -1 })
      .exec();
    return sanitizeId(found?._id);
  }

  private async saveTargetMap(
    changeRequest: ChangeRequestDocument,
    document: ExamDocument,
  ): Promise<void> {
    const testTargetId = sanitizeId(changeRequest.staging?.testTargetId);
    const productionTargetId = sanitizeId(document._id);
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
    before: ExamSnapshot | null;
    after: ExamSnapshot | null;
    payload: Record<string, unknown>;
  }): ApprovalStageResult {
    return {
      testTargetId: input.testTargetId,
      targetLabel: this.buildTargetLabel(input.after || input.before),
      summary: `${input.operation} bộ đề ${this.buildTargetLabel(input.after || input.before)}`,
      preview: {
        before: input.before,
        after: input.after,
        changedFields: this.getChangedFields(input.before, input.after),
      },
      stagedData: input.after,
      payload: input.payload,
    };
  }

  private async findExamOrThrow(
    model: Model<ExamDocument>,
    id: string,
  ): Promise<ExamDocument> {
    const exam = await model.findById(id).exec();
    if (!exam) throw new NotFoundException('Không tìm thấy bộ đề.');
    return exam;
  }

  private async updateExam(
    model: Model<ExamDocument>,
    id: string,
    payload: ExamPayload,
  ): Promise<ExamDocument> {
    const updated = await model
      .findByIdAndUpdate(id, this.toPersistedPayload(payload), { new: true })
      .exec();
    if (!updated) throw new NotFoundException('Không tìm thấy bộ đề.');
    return updated;
  }

  private async deleteExam(
    model: Model<ExamDocument>,
    id: string,
  ): Promise<ExamDocument> {
    const deleted = await model.findByIdAndDelete(id).exec();
    if (!deleted) throw new NotFoundException('Không tìm thấy bộ đề.');
    return deleted;
  }

  private async restoreExamFromSnapshot(
    model: Model<ExamDocument>,
    id: string,
    snapshot: ExamSnapshot | null,
  ): Promise<ExamDocument> {
    const restored = await model
      .findByIdAndUpdate(id, this.extractPersistedFields(snapshot), {
        new: true,
      })
      .exec();
    if (!restored) throw new NotFoundException('Không tìm thấy bộ đề.');
    return restored;
  }

  private async recreateExamFromSnapshot(
    model: Model<ExamDocument>,
    id: string,
    snapshot: ExamSnapshot | null,
  ): Promise<ExamDocument> {
    const existing = await model.findById(id).exec();
    if (existing) return existing;

    return model.create({
      ...this.extractPersistedFields(snapshot),
      _id: new Types.ObjectId(id),
    });
  }

  private toPersistedPayload(payload: ExamPayload): Partial<Exam> {
    return {
      name: payload.name,
      category: payload.category,
      time: payload.time,
      status: payload.status,
      questions: payload.questions.map((question) => ({
        order: question.order,
        questionId: new Types.ObjectId(question.questionId),
      })),
    };
  }

  private extractPersistedFields(snapshot: ExamSnapshot | null): Partial<Exam> {
    if (!snapshot) throw new BadRequestException('Thiếu snapshot rollback.');

    return {
      name: this.normalizeName(snapshot.name),
      category: this.normalizeCategory(snapshot.category),
      time: Number(snapshot.time),
      status: this.normalizeStatus(snapshot.status),
      questions: this.normalizeQuestionInputs(snapshot.questions).map(
        (question) => ({
          order: question.order,
          questionId: new Types.ObjectId(question.questionId),
        }),
      ),
    };
  }

  private buildSnapshot(document: ExamDocument | Record<string, unknown>) {
    const raw =
      typeof (document as ExamDocument).toObject === 'function'
        ? (document as ExamDocument).toObject({ virtuals: true })
        : document;
    const id = sanitizeId((raw as any).id || (raw as any)._id);

    return {
      ...raw,
      id,
      _id: id,
      category: sanitizeId((raw as any).category),
      status: sanitizeId((raw as any).status) || ExamStatus.ACTIVE,
      questions: Array.isArray((raw as any).questions)
        ? (raw as any).questions.map((question: any, index: number) => ({
            order: Number(question.order ?? index + 1),
            questionId: sanitizeId(question.questionId),
          }))
        : [],
    };
  }

  private async questionExists(
    model: Model<QuestionDocument>,
    id: string,
    category: ExamCategory,
  ): Promise<boolean> {
    return Types.ObjectId.isValid(id)
      ? Boolean(
          await model.exists({
            _id: new Types.ObjectId(id),
            category,
            status: QuestionStatus.ACTIVE,
          }),
        )
      : false;
  }

  private async examExists(
    model: Model<ExamDocument>,
    id: string,
  ): Promise<boolean> {
    return Types.ObjectId.isValid(id)
      ? Boolean(await model.exists({ _id: new Types.ObjectId(id) }))
      : false;
  }

  private normalizeCategory(value: unknown): ExamCategory {
    const category = sanitizeId(value).toUpperCase();
    if (category === ExamCategory.CO_SO) return ExamCategory.CO_SO;
    if (category === ExamCategory.CHUYEN_MON) return ExamCategory.CHUYEN_MON;
    throw new BadRequestException('Danh mục bộ đề không hợp lệ.');
  }

  private normalizeName(value: unknown): string {
    const name = normalizeQuestionContent(value);
    if (name.length < 3 || name.length > 120) {
      throw new BadRequestException('Tên bộ đề phải có từ 3 đến 120 ký tự.');
    }
    return name;
  }

  private normalizeStatus(value: unknown): ExamStatus {
    const status = sanitizeId(value) || ExamStatus.ACTIVE;
    if (!Object.values(ExamStatus).includes(status as ExamStatus)) {
      throw new BadRequestException(
        'Trạng thái bộ đề chỉ nhận active, inactive hoặc outDate.',
      );
    }
    return status as ExamStatus;
  }

  private requireObjectId(value: unknown, message: string): string {
    const id = sanitizeId(value);
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(message);
    }
    return id;
  }

  private buildFlexibleNameRegex(name: string): RegExp {
    const normalizedName = this.normalizeName(name);
    return new RegExp(
      `^${escapeRegex(normalizedName).replace(/\s+/g, '\\s+')}$`,
      'i',
    );
  }

  private buildContentKey(value: unknown): string {
    const decoded = decodeTextWithAnnotationMarkup(String(value ?? '')).text;
    return this.questionNormalizer.normalizeDuplicateText(decoded);
  }

  private buildTargetLabel(snapshot: ExamSnapshot | null): string {
    return sanitizeId(snapshot?.name) || 'bộ đề';
  }

  private getChangedFields(
    before: ExamSnapshot | null,
    after: ExamSnapshot | null,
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
}
