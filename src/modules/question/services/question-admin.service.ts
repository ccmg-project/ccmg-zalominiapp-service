import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { decodeTextWithAnnotationMarkup } from '../../../common/utils/annotation-markup.util';
import { BulkActionJobStoreService } from '../../../common/jobs/bulk-action-job-store.service';
import {
  type IStorageService,
  STORAGE_SERVICE,
} from '../../../common/storage/storage.interface';
import { sanitizeId } from '../../../common/utils/text-sanitizer.util';
import {
  ChangeModule,
  ChangeOperation,
} from '../../approval/constants/approval.constants';
import { ApprovalActor } from '../../approval/contracts/approval-handler.interface';
import { ApprovalModuleToggleService } from '../../approval/core/approval-module-toggle.service';
import { ApprovalRequestService } from '../../approval/core/approval-request.service';
import { Exam, ExamCategory, ExamDocument } from '../../exams/schemas/exam.schema';
import {
  QUESTION_BULK_ACTIONS,
  QUESTION_BULK_JOB_MODULE,
  type QuestionBulkAction,
} from '../constants/question-approval-actions.constant';
import {
  Question,
  QuestionDocument,
  QuestionStatus,
} from '../schemas/question.schema';
import { CreateQuestionDto } from '../dto/request/create-question.request.dto';
import { UpdateQuestionDto } from '../dto/request/update-question.request.dto';
import {
  BulkDeleteQuestionRequestDto,
  BulkUpdateQuestionStatusRequestDto,
  BulkUpdateQuestionTopicRequestDto,
  CheckQuestionExistenceRequestDto,
} from '../dto/request/question-admin.request.dto';
import { QuestionRepository } from '../repositories/question.repository';
import { QuestionPayloadNormalizerService } from './question-payload-normalizer.service';
import { QuestionService } from './question.service';

export interface QuestionEditorInfo {
  id?: string;
  username?: string;
  displayName?: string;
}

@Injectable()
export class QuestionAdminService {
  constructor(
    private readonly questionRepository: QuestionRepository,
    private readonly questionService: QuestionService,
    private readonly questionPayloadNormalizer: QuestionPayloadNormalizerService,
    private readonly bulkActionJobStore: BulkActionJobStoreService,
    private readonly approvalToggle: ApprovalModuleToggleService,
    private readonly approvalRequestService: ApprovalRequestService,
    @InjectModel(Exam.name)
    private readonly examModel: Model<ExamDocument>,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
  ) {}

  /**
   * Tạo câu hỏi theo route category-scoped của admin, category route là nguồn đáng tin cậy.
   */
  async createByCategory(
    category: string,
    dto: CreateQuestionDto,
    editorInfo?: QuestionEditorInfo | null,
    approvalActor?: ApprovalActor,
  ) {
    const normalizedCategory =
      this.questionPayloadNormalizer.normalizeCategory(category);
    const normalizedPayload = this.questionPayloadNormalizer.normalizeForSave(
      dto,
      {
        category: normalizedCategory,
        requireFullPayload: true,
        editorInfo,
      },
    );

    await this.ensureNoExactDuplicate(normalizedCategory, normalizedPayload);
    if (this.shouldQueueApproval()) {
      return this.approvalRequestService.createRequest({
        module: ChangeModule.QUESTION,
        operation: ChangeOperation.CREATE,
        category: normalizedCategory,
        payload: {
          ...dto,
          category: normalizedCategory,
          ...(editorInfo ? { lastEditedBy: editorInfo } : {}),
        } as Record<string, unknown>,
        requester: this.requireApprovalActor(approvalActor),
      });
    }

    const question = await this.questionRepository.create(normalizedPayload);
    return this.questionService.appendPresignedUrl(question);
  }

  /**
   * Cập nhật câu hỏi trong đúng category, chặn payload không có thay đổi nghiệp vụ.
   */
  async updateByCategory(
    category: string,
    questionId: string,
    dto: UpdateQuestionDto,
    editorInfo?: QuestionEditorInfo | null,
    approvalActor?: ApprovalActor,
  ) {
    const normalizedCategory =
      this.questionPayloadNormalizer.normalizeCategory(category);
    const existingQuestion = await this.getQuestionInCategoryOrThrow(
      normalizedCategory,
      questionId,
    );
    const beforeData = existingQuestion.toObject();
    const normalizedPayload = this.questionPayloadNormalizer.normalizeForSave(
      dto,
      {
        category: normalizedCategory,
        fallback: beforeData,
        requireFullPayload: true,
        requireBusinessChanges: true,
        editorInfo,
      },
    );

    await this.ensureNoExactDuplicate(
      normalizedCategory,
      normalizedPayload,
      questionId,
    );
    if (this.shouldQueueApproval()) {
      return this.approvalRequestService.createRequest({
        module: ChangeModule.QUESTION,
        operation: ChangeOperation.UPDATE,
        category: normalizedCategory,
        targetId: questionId,
        payload: {
          ...dto,
          category: normalizedCategory,
          ...(editorInfo ? { lastEditedBy: editorInfo } : {}),
        } as Record<string, unknown>,
        requester: this.requireApprovalActor(approvalActor),
      });
    }

    const updatedQuestion = await this.questionRepository.update(
      questionId,
      normalizedPayload,
    );
    if (!updatedQuestion) {
      throw new NotFoundException('Không tìm thấy câu hỏi.');
    }

    await this.cleanupQuestionAudioAfterChange({
      beforeQuestion: beforeData,
      afterQuestion: updatedQuestion.toObject(),
      questionId,
    });

    return this.questionService.appendPresignedUrl(updatedQuestion);
  }

  /**
   * Xóa câu hỏi sau khi kiểm tra đang được bộ đề tham chiếu hay không.
   */
  async deleteByCategory(
    category: string,
    questionId: string,
    approvalActor?: ApprovalActor,
  ) {
    const normalizedCategory =
      this.questionPayloadNormalizer.normalizeCategory(category);
    const existingQuestion = await this.getQuestionInCategoryOrThrow(
      normalizedCategory,
      questionId,
    );

    await this.ensureQuestionsAreNotUsed([questionId]);
    if (this.shouldQueueApproval()) {
      return this.approvalRequestService.createRequest({
        module: ChangeModule.QUESTION,
        operation: ChangeOperation.DELETE,
        category: normalizedCategory,
        targetId: questionId,
        payload: { deleted: true },
        requester: this.requireApprovalActor(approvalActor),
      });
    }

    const deletedQuestion = await this.questionRepository.delete(questionId);
    if (!deletedQuestion) {
      throw new NotFoundException('Không tìm thấy câu hỏi.');
    }

    await this.cleanupQuestionAudioAfterChange({
      beforeQuestion: existingQuestion.toObject(),
      afterQuestion: null,
      questionId,
    });

    return { id: questionId };
  }

  /**
   * Kiểm tra nhanh danh sách nội dung đã tồn tại trong category.
   */
  async checkExistence(category: string, dto: CheckQuestionExistenceRequestDto) {
    const normalizedCategory =
      this.questionPayloadNormalizer.normalizeCategory(category);
    const excludeId = sanitizeId(dto.excludeId);
    const candidates =
      await this.questionRepository.findDuplicateCandidatesByCategory(
        normalizedCategory,
        excludeId,
      );
    const candidateMap = new Map<string, any>();

    for (const candidate of candidates) {
      const data = candidate.toObject();
      const decodedContent = decodeTextWithAnnotationMarkup(
        data?.content || '',
      ).text;
      const key =
        this.questionPayloadNormalizer.normalizeDuplicateText(decodedContent);
      if (key && !candidateMap.has(key)) {
        candidateMap.set(key, data);
      }
    }

    const found: any[] = [];
    const missing: string[] = [];
    for (const content of dto.contents || []) {
      const key =
        this.questionPayloadNormalizer.normalizeDuplicateText(content);
      const matchedQuestion = key ? candidateMap.get(key) : null;
      if (matchedQuestion) {
        found.push(await this.questionService.appendPresignedUrl(matchedQuestion));
      } else if (sanitizeId(content)) {
        missing.push(content);
      }
    }

    return { found, missing };
  }

  /**
   * Cập nhật chuyên đề hàng loạt, hỗ trợ chạy đồng bộ hoặc job nền.
   */
  async bulkUpdateTopic(
    dto: BulkUpdateQuestionTopicRequestDto,
    editorInfo?: QuestionEditorInfo | null,
    approvalActor?: ApprovalActor,
  ) {
    if (this.shouldQueueApproval()) {
      return this.createBulkApprovalRequest({
        operation: ChangeOperation.UPDATE,
        action: QUESTION_BULK_ACTIONS.UPDATE_TOPIC,
        payload: {
          action: QUESTION_BULK_ACTIONS.UPDATE_TOPIC,
          questionIds: dto.questionIds || [],
          topicNumber: dto.topicNumber,
          ...(editorInfo ? { lastEditedBy: editorInfo } : {}),
        },
        requester: this.requireApprovalActor(approvalActor),
      });
    }

    return this.runBulkAction({
      async: Boolean(dto.async),
      action: QUESTION_BULK_ACTIONS.UPDATE_TOPIC,
      metadata: {
        totalTargets: dto.questionIds?.length || 0,
        topicNumber: dto.topicNumber,
      },
      execute: () => this.executeBulkUpdateTopic(dto, editorInfo),
    });
  }

  /**
   * Cập nhật trạng thái hàng loạt, giữ đúng enum status của ngân hàng câu hỏi.
   */
  async bulkUpdateStatus(
    dto: BulkUpdateQuestionStatusRequestDto,
    editorInfo?: QuestionEditorInfo | null,
    approvalActor?: ApprovalActor,
  ) {
    if (this.shouldQueueApproval()) {
      return this.createBulkApprovalRequest({
        operation: ChangeOperation.UPDATE,
        action: QUESTION_BULK_ACTIONS.UPDATE_STATUS,
        payload: {
          action: QUESTION_BULK_ACTIONS.UPDATE_STATUS,
          questionIds: dto.questionIds || [],
          status: dto.status,
          ...(editorInfo ? { lastEditedBy: editorInfo } : {}),
        },
        requester: this.requireApprovalActor(approvalActor),
      });
    }

    return this.runBulkAction({
      async: Boolean(dto.async),
      action: QUESTION_BULK_ACTIONS.UPDATE_STATUS,
      metadata: {
        totalTargets: dto.questionIds?.length || 0,
        status: dto.status,
      },
      execute: () => this.executeBulkUpdateStatus(dto, editorInfo),
    });
  }

  /**
   * Xóa nhanh nhiều câu hỏi, có kiểm tra usage trước khi xóa.
   */
  async bulkDelete(
    dto: BulkDeleteQuestionRequestDto,
    approvalActor?: ApprovalActor,
  ) {
    if (this.shouldQueueApproval()) {
      return this.createBulkApprovalRequest({
        operation: ChangeOperation.DELETE,
        action: QUESTION_BULK_ACTIONS.DELETE,
        payload: {
          action: QUESTION_BULK_ACTIONS.DELETE,
          questionIds: dto.questionIds || [],
          topicNumber: dto.topicNumber ?? null,
        },
        requester: this.requireApprovalActor(approvalActor),
      });
    }

    return this.runBulkAction({
      async: Boolean(dto.async),
      action: QUESTION_BULK_ACTIONS.DELETE,
      metadata: {
        totalTargets: dto.questionIds?.length || 0,
        topicNumber: dto.topicNumber ?? null,
      },
      execute: () => this.executeBulkDelete(dto),
    });
  }

  /**
   * Lấy trạng thái job bulk và kiểm tra đúng module/action question.
   */
  getBulkJobStatus(jobId: string) {
    const job = this.bulkActionJobStore.getJob(jobId);
    const allowedActions = Object.values(QUESTION_BULK_ACTIONS);
    if (
      job.module !== QUESTION_BULK_JOB_MODULE ||
      !allowedActions.includes(job.action as QuestionBulkAction)
    ) {
      throw new NotFoundException(
        'Job không hợp lệ cho thao tác câu hỏi đang yêu cầu.',
      );
    }

    return this.bulkActionJobStore.toResponse(job);
  }

  private async executeBulkUpdateTopic(
    dto: BulkUpdateQuestionTopicRequestDto,
    editorInfo?: QuestionEditorInfo | null,
  ) {
    const questionIds = this.normalizeQuestionIds(dto.questionIds);
    const questions = await this.getQuestionsByIdsOrThrow(questionIds);

    for (const question of questions) {
      this.questionPayloadNormalizer.assertTopicAllowedForCategory(
        question.category,
        dto.topicNumber,
      );
    }

    const modifiedCount = await this.questionRepository.updateManyByIds(
      questionIds,
      {
        $set: {
          topicNumber: dto.topicNumber,
          ...(editorInfo ? { lastEditedBy: editorInfo } : {}),
        },
      },
    );

    return {
      matched: questions.length,
      modified: modifiedCount,
      topicNumber: dto.topicNumber,
    };
  }

  private async executeBulkUpdateStatus(
    dto: BulkUpdateQuestionStatusRequestDto,
    editorInfo?: QuestionEditorInfo | null,
  ) {
    const questionIds = this.normalizeQuestionIds(dto.questionIds);
    const questions = await this.getQuestionsByIdsOrThrow(questionIds);
    if (!Object.values(QuestionStatus).includes(dto.status)) {
      throw new BadRequestException('Trạng thái câu hỏi không hợp lệ.');
    }

    const modifiedCount = await this.questionRepository.updateManyByIds(
      questionIds,
      {
        $set: {
          status: dto.status,
          ...(editorInfo ? { lastEditedBy: editorInfo } : {}),
        },
      },
    );

    return {
      matched: questions.length,
      modified: modifiedCount,
      status: dto.status,
    };
  }

  private async executeBulkDelete(dto: BulkDeleteQuestionRequestDto) {
    const questionIds = this.normalizeQuestionIds(dto.questionIds);
    const questions = await this.getQuestionsByIdsOrThrow(questionIds);

    if (Number.isInteger(dto.topicNumber)) {
      const mismatchedQuestion = questions.find(
        (question) => question.topicNumber !== dto.topicNumber,
      );
      if (mismatchedQuestion) {
        throw new BadRequestException(
          'Danh sách xóa có câu hỏi không thuộc chuyên đề đã chọn.',
        );
      }
    }

    await this.ensureQuestionsAreNotUsed(questionIds);
    const beforeData = questions.map((question) => question.toObject());
    const deletedCount = await this.questionRepository.deleteManyByIds(
      questionIds,
    );

    await Promise.allSettled(
      beforeData.map((question) =>
        this.cleanupQuestionAudioAfterChange({
          beforeQuestion: question,
          afterQuestion: null,
          questionId: sanitizeId(question?._id),
        }),
      ),
    );

    return {
      matched: questions.length,
      deleted: deletedCount,
      topicNumber: dto.topicNumber ?? null,
    };
  }

  private async runBulkAction(input: {
    async: boolean;
    action: QuestionBulkAction;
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
      module: QUESTION_BULK_JOB_MODULE,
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
              : 'Xử lý bulk câu hỏi thất bại.',
        });
      }
    });

    return {
      mode: 'async',
      ...this.bulkActionJobStore.toResponse(job),
    };
  }

  private async createBulkApprovalRequest(input: {
    operation: ChangeOperation;
    action: QuestionBulkAction;
    payload: Record<string, unknown>;
    requester: ApprovalActor;
  }) {
    // Các thao tác bulk không đại diện cho một document cụ thể nên dùng targetId ổn định theo action.
    const request = await this.approvalRequestService.createRequest({
      module: ChangeModule.QUESTION,
      operation: input.operation,
      targetId: input.action,
      payload: input.payload,
      requester: input.requester,
    });

    return {
      mode: 'approval',
      ...request,
    };
  }

  private async ensureNoExactDuplicate(
    category: ExamCategory,
    payload: Partial<Question>,
    excludeId?: string,
  ): Promise<void> {
    const incomingContentKey =
      this.questionPayloadNormalizer.normalizeDuplicateText(payload.content);
    const incomingOptionKey = this.questionPayloadNormalizer.buildOptionCompareKey(
      payload.options as any[],
    );

    const candidates =
      await this.questionRepository.findDuplicateCandidatesByCategory(
        category,
        excludeId,
      );

    const duplicate = candidates.find((candidate) => {
      const data = candidate.toObject();
      const candidateContent = decodeTextWithAnnotationMarkup(
        data?.content || '',
      ).text;
      const candidateContentKey =
        this.questionPayloadNormalizer.normalizeDuplicateText(candidateContent);
      const candidateOptionKey =
        this.questionPayloadNormalizer.buildOptionCompareKey(data?.options);

      return (
        candidateContentKey === incomingContentKey &&
        candidateOptionKey === incomingOptionKey
      );
    });

    if (duplicate) {
      throw new ConflictException('Câu hỏi đã tồn tại trong danh mục này.');
    }
  }

  private async getQuestionInCategoryOrThrow(
    category: ExamCategory,
    questionId: string,
  ): Promise<QuestionDocument> {
    this.assertValidObjectId(questionId);
    const question = await this.questionRepository.findByCategoryAndId(
      category,
      questionId,
    );
    if (!question) {
      throw new NotFoundException('Không tìm thấy câu hỏi trong danh mục.');
    }
    return question;
  }

  private normalizeQuestionIds(questionIds: string[]): string[] {
    const normalizedIds = Array.from(
      new Set((Array.isArray(questionIds) ? questionIds : []).map(sanitizeId)),
    ).filter(Boolean);

    if (normalizedIds.length === 0) {
      throw new BadRequestException('Vui lòng chọn ít nhất một câu hỏi.');
    }
    for (const questionId of normalizedIds) {
      this.assertValidObjectId(questionId);
    }

    return normalizedIds;
  }

  private async getQuestionsByIdsOrThrow(questionIds: string[]) {
    const questions = await this.questionRepository.findByIds(questionIds);
    if (questions.length !== questionIds.length) {
      throw new NotFoundException(
        'Một hoặc nhiều câu hỏi không tồn tại trong hệ thống.',
      );
    }
    return questions;
  }

  private async ensureQuestionsAreNotUsed(questionIds: string[]): Promise<void> {
    const objectIds = questionIds.map((questionId) => new Types.ObjectId(questionId));
    const usedCount = await this.examModel.countDocuments({
      'questions.questionId': { $in: objectIds },
    });
    if (usedCount > 0) {
      throw new ConflictException(
        'Có câu hỏi đang được sử dụng trong bộ đề, không thể xóa.',
      );
    }
  }

  private async cleanupQuestionAudioAfterChange(input: {
    beforeQuestion: any;
    afterQuestion: any | null;
    questionId: string;
  }): Promise<void> {
    const beforeKeys = this.questionPayloadNormalizer.collectAudioKeys(
      input.beforeQuestion,
    );
    const afterKeys = this.questionPayloadNormalizer.collectAudioKeys(
      input.afterQuestion,
    );
    const obsoleteKeys = [...beforeKeys].filter((key) => !afterKeys.has(key));
    const orphanKeys = await this.findOrphanQuestionAudioKeys(
      input.questionId,
      afterKeys,
    );
    const keysToDelete = Array.from(new Set([...obsoleteKeys, ...orphanKeys]));

    await Promise.allSettled(
      keysToDelete.map((key) => this.storageService.deleteFileByKey(key)),
    );
  }

  private async findOrphanQuestionAudioKeys(
    questionId: string,
    keepKeys: Set<string>,
  ): Promise<string[]> {
    const normalizedQuestionId = sanitizeId(questionId);
    if (!normalizedQuestionId) return [];

    try {
      const prefix = `voices/questions/${normalizedQuestionId}`;
      const keys = await this.storageService.listKeysByPrefix(prefix);
      return keys.filter((key) => !keepKeys.has(key));
    } catch {
      return [];
    }
  }

  private assertValidObjectId(id: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Không tìm thấy câu hỏi.');
    }
  }

  private shouldQueueApproval(): boolean {
    return this.approvalToggle.isEnabledFor(ChangeModule.QUESTION);
  }

  private requireApprovalActor(actor?: ApprovalActor): ApprovalActor {
    if (!actor?.id || !actor?.username) {
      throw new BadRequestException('Thiếu thông tin người tạo yêu cầu duyệt.');
    }
    return actor;
  }
}
