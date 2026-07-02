import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BulkActionJobStoreService } from '../../../common/jobs/bulk-action-job-store.service';
import { decodeTextWithAnnotationMarkup } from '../../../common/utils/annotation-markup.util';
import {
  escapeRegex,
  normalizeQuestionContent,
  sanitizeId,
} from '../../../common/utils/text-sanitizer.util';
import {
  ChangeModule,
  ChangeOperation,
} from '../../approval/constants/approval.constants';
import { ApprovalActor } from '../../approval/contracts/approval-handler.interface';
import { ApprovalModuleToggleService } from '../../approval/core/approval-module-toggle.service';
import { ApprovalRequestService } from '../../approval/core/approval-request.service';
import {
  Question,
  QuestionDocument,
  QuestionStatus,
} from '../../questions/schemas/question.schema';
import {
  BulkUpdateExamStatusRequestDto,
  CreateAdminExamRequestDto,
} from '../dto/exam-admin.request.dto';
import { ExamRepository } from '../repositories/exam.repository';
import { Exam, ExamCategory, ExamStatus } from '../schemas/exam.schema';
import { ExamCompositionRuleService } from './exam-composition-rule.service';

export const EXAM_BULK_JOB_MODULE = 'exams';
export const EXAM_BULK_ACTIONS = {
  UPDATE_STATUS: 'bulk_update_exam_status',
} as const;

type ExamBulkAction =
  (typeof EXAM_BULK_ACTIONS)[keyof typeof EXAM_BULK_ACTIONS];

interface ExamQuestionInput {
  order: number;
  questionId: string;
}

interface AdminExamPayload extends Partial<Exam> {
  name: string;
  category: ExamCategory;
  time: number;
  status: ExamStatus;
  questions: { order: number; questionId: Types.ObjectId }[];
}

@Injectable()
export class ExamAdminService {
  constructor(
    private readonly examRepository: ExamRepository,
    private readonly compositionRuleService: ExamCompositionRuleService,
    private readonly bulkActionJobStore: BulkActionJobStoreService,
    private readonly approvalToggle: ApprovalModuleToggleService,
    private readonly approvalRequestService: ApprovalRequestService,
    @InjectModel(Question.name)
    private readonly questionModel: Model<QuestionDocument>,
  ) {}

  /**
   * Kiểm tra trùng tên bộ đề trắc nghiệm trong cùng category.
   */
  async checkDuplicateName(input: {
    name: string;
    category: ExamCategory;
    excludeId?: string;
  }) {
    const category = this.normalizeCategory(input.category);
    const excludeId = sanitizeId(input.excludeId);
    if (excludeId) {
      this.assertValidObjectId(excludeId, 'ID loại trừ không hợp lệ.');
    }

    const exists = await this.examRepository.existsByName(
      this.buildFlexibleNameRegex(input.name),
      category,
      excludeId || undefined,
    );

    return { exists };
  }

  /**
   * Lấy danh sách đề trắc nghiệm theo category cho màn quản trị.
   */
  async listMultipleChoiceExams(category: string) {
    const normalizedCategory = this.normalizeCategory(category);
    const exams =
      await this.examRepository.findByCategoryForAdmin(normalizedCategory);

    return exams.map((exam) => this.mapExam(exam));
  }

  /**
   * Lấy chi tiết đề trắc nghiệm theo category để tránh đọc nhầm dữ liệu ngoài phạm vi.
   */
  async getMultipleChoiceExam(category: string, examId: string) {
    const normalizedCategory = this.normalizeCategory(category);
    this.assertValidObjectId(examId, 'ID bộ đề không hợp lệ.');

    const exam = await this.examRepository.findOneByCategoryAndId(
      normalizedCategory,
      examId,
    );
    if (!exam) {
      throw new NotFoundException('Không tìm thấy bộ đề trắc nghiệm.');
    }

    return this.mapExam(exam);
  }

  /**
   * Tạo đề trắc nghiệm với đầy đủ rule: active question, đúng category và đúng công thức chuyên đề.
   */
  async createMultipleChoiceExam(
    category: string,
    dto: CreateAdminExamRequestDto,
    approvalActor?: ApprovalActor,
  ) {
    const normalizedCategory = this.normalizeCategory(category);
    const payload = await this.buildExamPayload(normalizedCategory, dto);

    await this.ensureNameIsUnique(payload.name, normalizedCategory);
    if (this.shouldQueueApproval()) {
      return this.approvalRequestService.createRequest({
        module: ChangeModule.EXAM,
        operation: ChangeOperation.CREATE,
        category: normalizedCategory,
        payload: this.toApprovalPayload(payload),
        requester: this.requireApprovalActor(approvalActor),
      });
    }

    const exam = await this.examRepository.createAdminExam(payload);

    return this.mapExam(exam);
  }

  /**
   * Cập nhật đề trắc nghiệm, kiểm tra lại toàn bộ danh sách câu hỏi như khi tạo.
   */
  async updateMultipleChoiceExam(
    category: string,
    examId: string,
    dto: CreateAdminExamRequestDto,
    approvalActor?: ApprovalActor,
  ) {
    const normalizedCategory = this.normalizeCategory(category);
    this.assertValidObjectId(examId, 'ID bộ đề không hợp lệ.');

    await this.getMultipleChoiceExam(normalizedCategory, examId);

    const payload = await this.buildExamPayload(normalizedCategory, dto);
    await this.ensureNameIsUnique(payload.name, normalizedCategory, examId);
    if (this.shouldQueueApproval()) {
      return this.approvalRequestService.createRequest({
        module: ChangeModule.EXAM,
        operation: ChangeOperation.UPDATE,
        category: normalizedCategory,
        targetId: examId,
        payload: this.toApprovalPayload(payload),
        requester: this.requireApprovalActor(approvalActor),
      });
    }

    const exam = await this.examRepository.updateByCategoryAndId(
      normalizedCategory,
      examId,
      payload,
    );
    if (!exam) {
      throw new NotFoundException('Không tìm thấy bộ đề trắc nghiệm.');
    }

    return this.mapExam(exam);
  }

  /**
   * Xóa đề trắc nghiệm theo đúng category/type.
   */
  async deleteMultipleChoiceExam(
    category: string,
    examId: string,
    approvalActor?: ApprovalActor,
  ) {
    const normalizedCategory = this.normalizeCategory(category);
    this.assertValidObjectId(examId, 'ID bộ đề không hợp lệ.');

    await this.getMultipleChoiceExam(normalizedCategory, examId);

    if (this.shouldQueueApproval()) {
      return this.approvalRequestService.createRequest({
        module: ChangeModule.EXAM,
        operation: ChangeOperation.DELETE,
        category: normalizedCategory,
        targetId: examId,
        payload: { deleted: true },
        requester: this.requireApprovalActor(approvalActor),
      });
    }

    const deleted = await this.examRepository.deleteByCategoryAndId(
      normalizedCategory,
      examId,
    );
    if (!deleted) {
      throw new NotFoundException('Không tìm thấy bộ đề trắc nghiệm.');
    }

    return { id: examId };
  }

  /**
   * Random danh sách câu hỏi trắc nghiệm theo đúng công thức chuyên đề của category.
   */
  async randomMultipleChoiceQuestions(category: string) {
    const normalizedCategory = this.normalizeCategory(category);
    const rule = this.compositionRuleService.getRule(normalizedCategory);
    const activeQuestions = await this.questionModel
      .find({
        category: normalizedCategory,
        status: QuestionStatus.ACTIVE,
        topicNumber: { $in: rule.allowedTopics },
      })
      .select('_id content topicNumber')
      .lean()
      .exec();

    const topicMap = this.buildTopicCandidateMap(activeQuestions);
    const selectedIds = new Set<string>();
    const selectedContentKeys = new Set<string>();
    const selectedQuestions: any[] = [];

    for (const step of rule.randomPlan) {
      if (step.type === 'min_per_topic') {
        const picked = this.pickMinimumByTopic({
          topics: step.topics,
          minPerTopic: step.min,
          topicMap,
          selectedIds,
          selectedContentKeys,
        });
        if (!picked) {
          throw new BadRequestException(
            `Không đủ dữ liệu để random theo công thức: ${step.label}.`,
          );
        }
        selectedQuestions.push(...picked);
      }

      if (step.type === 'pick_count_from_topics') {
        const picked = this.pickRandomByTopicGroup({
          topics: step.topics,
          count: step.count,
          topicMap,
          selectedIds,
          selectedContentKeys,
        });
        if (picked.length !== step.count) {
          throw new BadRequestException(
            `Không đủ dữ liệu để random theo công thức: ${step.label}. Cần ${step.count}, hiện chọn được ${picked.length}.`,
          );
        }
        selectedQuestions.push(...picked);
      }
    }

    const topicNumbers = selectedQuestions.map((question) =>
      Number(question.topicNumber),
    );
    this.compositionRuleService.validateMultipleChoiceComposition(
      normalizedCategory,
      topicNumbers,
    );

    return {
      category: normalizedCategory,
      total: rule.total,
      randomMode: 'composition_rule',
      compositionFormula:
        normalizedCategory === ExamCategory.CO_SO
          ? '12 câu bắt buộc (chuyên đề 1-12) + 14 câu (chuyên đề 1-3) + 14 câu (chuyên đề 1-12)'
          : '40 câu = 20 câu chuyên đề 13 + 20 câu chuyên đề 14',
      topicDistribution:
        this.compositionRuleService.summarizeTopicDistribution(topicNumbers),
      questionIds: this.shuffleList(selectedQuestions).map((question) =>
        sanitizeId(question._id),
      ),
    };
  }

  /**
   * Cập nhật trạng thái nhiều bộ đề, hỗ trợ chạy sync hoặc job nền.
   */
  async bulkUpdateStatus(dto: BulkUpdateExamStatusRequestDto) {
    return this.runBulkAction({
      async: Boolean(dto.async),
      action: EXAM_BULK_ACTIONS.UPDATE_STATUS,
      metadata: {
        totalTargets: dto.examIds?.length || 0,
        status: dto.status,
      },
      execute: () => this.executeBulkUpdateStatus(dto),
    });
  }

  /**
   * Lấy trạng thái job bulk và chặn đọc nhầm job của module khác.
   */
  getBulkJobStatus(jobId: string) {
    const job = this.bulkActionJobStore.getJob(jobId);
    if (
      job.module !== EXAM_BULK_JOB_MODULE ||
      job.action !== EXAM_BULK_ACTIONS.UPDATE_STATUS
    ) {
      throw new NotFoundException(
        'Job không hợp lệ cho thao tác bộ đề đang yêu cầu.',
      );
    }

    return this.bulkActionJobStore.toResponse(job);
  }

  private async buildExamPayload(
    category: ExamCategory,
    dto: CreateAdminExamRequestDto,
  ): Promise<AdminExamPayload> {
    const name = this.normalizeName(dto.name);
    const status = dto.status || ExamStatus.ACTIVE;
    const validatedQuestions = await this.validateExamQuestions(
      category,
      dto.questions,
    );

    return {
      name,
      category,
      time: Number(dto.time),
      status,
      questions: validatedQuestions.questions,
    };
  }

  private async validateExamQuestions(
    category: ExamCategory,
    questions: ExamQuestionInput[],
  ) {
    const normalizedQuestions = this.normalizeQuestionInputs(questions);
    const questionIds = normalizedQuestions.map(
      (question) => question.questionId,
    );
    const docs = await this.questionModel
      .find({
        _id: {
          $in: questionIds.map((questionId) => new Types.ObjectId(questionId)),
        },
        category,
      })
      .lean()
      .exec();

    if (docs.length !== questionIds.length) {
      throw new BadRequestException(
        'Danh sách câu hỏi có phần tử không tồn tại hoặc sai danh mục.',
      );
    }

    const docMap = new Map(docs.map((doc: any) => [sanitizeId(doc._id), doc]));
    const contentKeys = new Set<string>();
    const topicNumbers: number[] = [];

    for (const item of normalizedQuestions) {
      const doc = docMap.get(item.questionId);
      if (!doc) continue;

      this.validateMultipleChoiceQuestion(doc, category);
      topicNumbers.push(Number(doc.topicNumber));

      const viTranslation = this.getTranslation(doc, 'vi');
      const contentKey = this.buildContentKey(viTranslation?.content);
      if (contentKey && contentKeys.has(contentKey)) {
        throw new BadRequestException(
          'Danh sách câu hỏi chứa nội dung trùng nhau sau khi chuẩn hóa.',
        );
      }
      if (contentKey) contentKeys.add(contentKey);
    }

    this.compositionRuleService.validateMultipleChoiceComposition(
      category,
      topicNumbers,
    );

    return {
      questions: normalizedQuestions.map((question) => ({
        order: question.order,
        questionId: new Types.ObjectId(question.questionId),
      })),
      topicNumbers,
    };
  }

  private normalizeQuestionInputs(
    questions: ExamQuestionInput[],
  ): ExamQuestionInput[] {
    const sourceQuestions = Array.isArray(questions) ? questions : [];
    const seenIds = new Set<string>();
    const normalizedQuestions = sourceQuestions.map((question) => {
      const questionId = sanitizeId(question.questionId);
      this.assertValidObjectId(
        questionId,
        'Danh sách câu hỏi có ID không hợp lệ.',
      );
      if (seenIds.has(questionId)) {
        throw new BadRequestException(
          'Danh sách câu hỏi chứa phần tử trùng ID.',
        );
      }
      seenIds.add(questionId);
      return {
        order: Number(question.order),
        questionId,
      };
    });

    if (normalizedQuestions.length === 0) {
      throw new BadRequestException(
        'Danh sách câu hỏi phải có ít nhất một phần tử.',
      );
    }

    return normalizedQuestions;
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

  private async ensureNameIsUnique(
    name: string,
    category: ExamCategory,
    excludeId?: string,
  ): Promise<void> {
    const exists = await this.examRepository.existsByName(
      this.buildFlexibleNameRegex(name),
      category,
      excludeId,
    );
    if (exists) {
      throw new ConflictException('Tên bộ đề đã tồn tại trong danh mục này.');
    }
  }

  private async executeBulkUpdateStatus(dto: BulkUpdateExamStatusRequestDto) {
    const examIds = this.normalizeExamIds(dto.examIds);
    const exams = await this.examRepository.findByIds(examIds);
    const examMap = new Map(
      exams.map((exam: any) => [sanitizeId(exam._id), exam]),
    );
    const results: Array<Record<string, unknown>> = [];

    for (const examId of examIds) {
      const exam = examMap.get(examId);
      if (!exam) {
        results.push({
          examId,
          status: 'failed',
          message: 'Không tìm thấy bộ đề tương ứng.',
        });
        continue;
      }

      if (exam.status === dto.status) {
        results.push({
          examId,
          status: 'skipped',
          message: 'Bộ đề đã ở đúng trạng thái, không cần cập nhật.',
        });
        continue;
      }

      await this.examRepository.updateStatusById(examId, dto.status);
      results.push({
        examId,
        status: 'updated',
        category: exam.category,
        message: 'Đã cập nhật trạng thái bộ đề thành công.',
      });
    }

    return {
      summary: {
        total: examIds.length,
        updated: results.filter((item) => item.status === 'updated').length,
        skipped: results.filter((item) => item.status === 'skipped').length,
        failed: results.filter((item) => item.status === 'failed').length,
        targetStatus: dto.status,
      },
      results,
    };
  }

  private async runBulkAction(input: {
    async: boolean;
    action: ExamBulkAction;
    metadata: Record<string, unknown>;
    execute: () => Promise<Record<string, unknown>>;
  }) {
    if (!input.async) {
      const result = await input.execute();
      return {
        mode: 'sync',
        ...result,
      };
    }

    const job = this.bulkActionJobStore.createJob({
      module: EXAM_BULK_JOB_MODULE,
      action: input.action,
      metadata: input.metadata,
    });

    setImmediate(async () => {
      this.bulkActionJobStore.markRunning(job.jobId);
      try {
        const result = await input.execute();
        this.bulkActionJobStore.markCompleted(job.jobId, result);
      } catch (error) {
        this.bulkActionJobStore.markFailed(job.jobId, {
          message:
            error instanceof Error
              ? error.message
              : 'Xử lý bulk bộ đề thất bại.',
        });
      }
    });

    return {
      mode: 'async',
      ...this.bulkActionJobStore.toResponse(job),
    };
  }

  private normalizeExamIds(examIds: string[]): string[] {
    const normalizedIds = Array.from(
      new Set((Array.isArray(examIds) ? examIds : []).map(sanitizeId)),
    ).filter(Boolean);

    if (normalizedIds.length === 0) {
      throw new BadRequestException('Vui lòng chọn ít nhất một bộ đề.');
    }
    for (const examId of normalizedIds) {
      this.assertValidObjectId(examId, 'Danh sách bộ đề có ID không hợp lệ.');
    }

    return normalizedIds;
  }

  private normalizeCategory(value: unknown): ExamCategory {
    const normalized = sanitizeId(value).toUpperCase();
    if (normalized === ExamCategory.CO_SO) return ExamCategory.CO_SO;
    if (normalized === ExamCategory.CHUYEN_MON) return ExamCategory.CHUYEN_MON;
    throw new BadRequestException('Danh mục bộ đề không hợp lệ.');
  }

  private normalizeName(value: unknown): string {
    const name = String(value ?? '')
      .trim()
      .replace(/\s+/g, ' ');
    if (name.length < 3 || name.length > 120) {
      throw new BadRequestException('Tên bộ đề phải có từ 3 đến 120 ký tự.');
    }
    return name;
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
    return normalizeQuestionContent(decoded)
      .toLowerCase()
      .replace(/[\p{P}\p{S}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private getTranslation(question: any, language: string) {
    const translations = question?.translations;
    if (!translations) return null;
    if (translations instanceof Map) return translations.get(language);
    return translations[language] || null;
  }

  /**
   * Kiểm tra bộ đề có cần đi qua approval hay được ghi trực tiếp vào DB runtime.
   */
  private shouldQueueApproval(): boolean {
    return this.approvalToggle.isEnabledFor(ChangeModule.EXAM);
  }

  /**
   * Bắt buộc có actor khi bật approval để request lưu đủ thông tin audit.
   */
  private requireApprovalActor(actor?: ApprovalActor): ApprovalActor {
    if (!actor) {
      throw new BadRequestException('Thiếu thông tin người tạo yêu cầu duyệt.');
    }
    return actor;
  }

  /**
   * Chuyển payload có ObjectId sang JSON thuần để lưu an toàn trong change request.
   */
  private toApprovalPayload(payload: AdminExamPayload): Record<string, unknown> {
    return {
      name: payload.name,
      category: payload.category,
      time: payload.time,
      status: payload.status,
      questions: payload.questions.map((question) => ({
        order: question.order,
        questionId: sanitizeId(question.questionId),
      })),
    };
  }

  private buildTopicCandidateMap(questions: any[]): Map<number, any[]> {
    const topicMap = new Map<number, any[]>();
    for (const question of questions) {
      const topicNumber = Number(question.topicNumber);
      if (!Number.isInteger(topicNumber)) continue;
      const list = topicMap.get(topicNumber) || [];
      list.push({
        ...question,
        idKey: sanitizeId(question._id),
        contentKey: this.buildContentKey(this.getTranslation(question, 'vi')?.content),
      });
      topicMap.set(topicNumber, list);
    }

    for (const [topicNumber, list] of topicMap.entries()) {
      topicMap.set(topicNumber, this.shuffleList(list));
    }

    return topicMap;
  }

  private pickMinimumByTopic(input: {
    topics: readonly number[];
    minPerTopic: number;
    topicMap: Map<number, any[]>;
    selectedIds: Set<string>;
    selectedContentKeys: Set<string>;
  }): any[] | null {
    const picked: any[] = [];
    const pickForTopic = (topicIndex: number): boolean => {
      if (topicIndex >= input.topics.length) return true;

      const topicNumber = input.topics[topicIndex];
      const candidates = this.getAvailableCandidates(
        input.topicMap.get(topicNumber) || [],
        input.selectedIds,
        input.selectedContentKeys,
      );
      if (candidates.length < input.minPerTopic) return false;

      for (const candidate of candidates) {
        this.markSelected(
          candidate,
          input.selectedIds,
          input.selectedContentKeys,
        );
        picked.push(candidate);

        if (pickForTopic(topicIndex + 1)) return true;

        picked.pop();
        this.unmarkSelected(
          candidate,
          input.selectedIds,
          input.selectedContentKeys,
        );
      }

      return false;
    };

    return pickForTopic(0) ? picked : null;
  }

  private pickRandomByTopicGroup(input: {
    topics: readonly number[];
    count: number;
    topicMap: Map<number, any[]>;
    selectedIds: Set<string>;
    selectedContentKeys: Set<string>;
  }): any[] {
    const pool = this.shuffleList(
      input.topics.flatMap(
        (topicNumber) => input.topicMap.get(topicNumber) || [],
      ),
    );
    const picked: any[] = [];

    for (const candidate of pool) {
      if (picked.length >= input.count) break;
      if (
        input.selectedIds.has(candidate.idKey) ||
        input.selectedContentKeys.has(candidate.contentKey)
      ) {
        continue;
      }
      this.markSelected(
        candidate,
        input.selectedIds,
        input.selectedContentKeys,
      );
      picked.push(candidate);
    }

    return picked;
  }

  private getAvailableCandidates(
    candidates: any[],
    selectedIds: Set<string>,
    selectedContentKeys: Set<string>,
  ): any[] {
    return candidates.filter(
      (candidate) =>
        !selectedIds.has(candidate.idKey) &&
        !selectedContentKeys.has(candidate.contentKey),
    );
  }

  private markSelected(
    candidate: any,
    selectedIds: Set<string>,
    selectedContentKeys: Set<string>,
  ): void {
    selectedIds.add(candidate.idKey);
    if (candidate.contentKey) selectedContentKeys.add(candidate.contentKey);
  }

  private unmarkSelected(
    candidate: any,
    selectedIds: Set<string>,
    selectedContentKeys: Set<string>,
  ): void {
    selectedIds.delete(candidate.idKey);
    if (candidate.contentKey) selectedContentKeys.delete(candidate.contentKey);
  }

  private shuffleList<T>(items: T[]): T[] {
    const result = [...items];
    for (let index = result.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [result[index], result[randomIndex]] = [
        result[randomIndex],
        result[index],
      ];
    }
    return result;
  }

  private mapExam(exam: any) {
    return {
      id: sanitizeId(exam?._id || exam?.id),
      name: exam?.name,
      category: exam?.category,
      time: exam?.time,
      status: exam?.status || ExamStatus.ACTIVE,
      questions: Array.isArray(exam?.questions) ? exam.questions : [],
      questionCount: Array.isArray(exam?.questions) ? exam.questions.length : 0,
      createdAt: exam?.createdAt,
      updatedAt: exam?.updatedAt,
    };
  }

  private assertValidObjectId(id: string, message: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(message);
    }
  }
}
