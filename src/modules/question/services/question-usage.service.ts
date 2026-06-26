import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BulkActionJobStoreService } from '../../../common/jobs/bulk-action-job-store.service';
import {
  ChangeModule,
  ChangeOperation,
} from '../../approval/constants/approval.constants';
import { ApprovalActor } from '../../approval/contracts/approval-handler.interface';
import { ApprovalModuleToggleService } from '../../approval/core/approval-module-toggle.service';
import { ApprovalRequestService } from '../../approval/core/approval-request.service';
import {
  Exam,
  ExamCategory,
  ExamDocument,
} from '../../exams/schemas/exam.schema';
import {
  ExamHistory,
  ExamHistoryDocument,
} from '../../exams/schemas/exam-history.schema';
import { QuestionRepository } from '../repositories/question.repository';
import { QuestionDocument } from '../schemas/question.schema';
import {
  QUESTION_EXAM_HISTORY_SYNC_ACTION,
  QUESTION_USAGE_JOB_MODULE,
} from '../constants/question-approval-actions.constant';
import { QuestionPayloadNormalizerService } from './question-payload-normalizer.service';

@Injectable()
export class QuestionUsageService {
  constructor(
    private readonly questionRepository: QuestionRepository,
    private readonly questionPayloadNormalizer: QuestionPayloadNormalizerService,
    private readonly bulkActionJobStore: BulkActionJobStoreService,
    private readonly approvalToggle: ApprovalModuleToggleService,
    private readonly approvalRequestService: ApprovalRequestService,
    @InjectModel(Exam.name)
    private readonly examModel: Model<ExamDocument>,
    @InjectModel(ExamHistory.name)
    private readonly examHistoryModel: Model<ExamHistoryDocument>,
  ) {}

  /**
   * Kiểm tra câu hỏi có đang được bộ đề tham chiếu hay không.
   */
  async getExamUsage(category: string, questionId: string) {
    const question = await this.getQuestionInCategoryOrThrow(
      category,
      questionId,
    );
    const objectId = new Types.ObjectId(questionId);
    const [usageCount, exams] = await Promise.all([
      this.examModel.countDocuments({ 'questions.questionId': objectId }),
      this.examModel
        .find({ 'questions.questionId': objectId })
        .select('_id name category status')
        .lean()
        .exec(),
    ]);

    return {
      questionId: String(question._id),
      category: question.category,
      used: usageCount > 0,
      usageCount,
      exams: exams.map((exam: any) => ({
        id: String(exam._id),
        name: exam.name,
        category: exam.category,
        status: exam.status,
      })),
    };
  }

  /**
   * Kiểm tra snapshot trong exam-history có lệch với câu hỏi hiện tại hay không.
   */
  async getExamHistoryUsage(category: string, questionId: string) {
    const question = await this.getQuestionInCategoryOrThrow(
      category,
      questionId,
    );
    const snapshots = this.buildQuestionSnapshots(question);
    const questionIdCandidates = this.buildQuestionIdCandidates(questionId);
    const questionIdSet = new Set(
      questionIdCandidates.map((candidate) => String(candidate)),
    );
    const histories = await this.examHistoryModel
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
        
        let isOutdated = true;
        for (const snap of Object.values(snapshots)) {
          if (!this.isSnapshotOutdated(answer.questionSnapshot, snap, answer.questionStatus, question.status)) {
            isOutdated = false;
            break;
          }
        }
        
        if (isOutdated) {
          outdatedAnswerCount += 1;
        }
      }
    }

    return {
      questionId,
      category: question.category,
      historyCount: histories.length,
      answerUsageCount,
      outdatedAnswerCount,
      canSyncExamHistories: outdatedAnswerCount > 0,
    };
  }

  /**
   * Đồng bộ snapshot câu hỏi hiện tại vào các answer trong exam-history.
   */
  async syncExamHistories(input: {
    category: string;
    questionId: string;
    async?: boolean;
    approvalActor?: ApprovalActor;
  }) {
    const usage = await this.getExamHistoryUsage(
      input.category,
      input.questionId,
    );
    if (!usage.canSyncExamHistories) {
      throw new ConflictException(
        'Dữ liệu lịch sử thi đã đồng bộ với câu hỏi hiện tại, không cần cập nhật lại.',
      );
    }

    if (this.approvalToggle.isEnabledFor(ChangeModule.QUESTION)) {
      return this.createSyncApprovalRequest({
        category: usage.category,
        questionId: input.questionId,
        usage,
        requester: this.requireApprovalActor(input.approvalActor),
      });
    }

    if (input.async !== false) {
      const job = this.bulkActionJobStore.createJob({
        module: QUESTION_USAGE_JOB_MODULE,
        action: QUESTION_EXAM_HISTORY_SYNC_ACTION,
        metadata: {
          category: usage.category,
          questionId: input.questionId,
          totalTargets: usage.outdatedAnswerCount,
        },
      });

      setImmediate(async () => {
        this.bulkActionJobStore.markRunning(job.jobId);
        try {
          const result = await this.executeSyncExamHistories(
            input.category,
            input.questionId,
            job.jobId,
          );
          this.bulkActionJobStore.markCompleted(job.jobId, result);
        } catch (error) {
          this.bulkActionJobStore.markFailed(job.jobId, {
            message:
              error instanceof Error
                ? error.message
                : 'Đồng bộ lịch sử thi thất bại.',
          });
        }
      });

      return {
        mode: 'async',
        ...this.bulkActionJobStore.toResponse(job),
      };
    }

    return {
      mode: 'sync',
      ...(await this.executeSyncExamHistories(
        input.category,
        input.questionId,
      )),
    };
  }

  private async createSyncApprovalRequest(input: {
    category: string;
    questionId: string;
    usage: Record<string, unknown>;
    requester: ApprovalActor;
  }) {
    // Sync exam-history không sửa question, nhưng vẫn cần request duyệt vì tác động dữ liệu lịch sử thi.
    const request = await this.approvalRequestService.createRequest({
      module: ChangeModule.QUESTION,
      operation: ChangeOperation.UPDATE,
      category: input.category,
      targetId: input.questionId,
      payload: {
        action: QUESTION_EXAM_HISTORY_SYNC_ACTION,
        questionId: input.questionId,
        category: input.category,
        usage: input.usage,
      },
      requester: input.requester,
    });

    return {
      mode: 'approval',
      ...request,
    };
  }

  private requireApprovalActor(actor?: ApprovalActor): ApprovalActor {
    if (!actor?.id || !actor?.username) {
      throw new BadRequestException('Thiếu thông tin người tạo yêu cầu duyệt.');
    }
    return actor;
  }

  /**
   * Lấy trạng thái job sync exam-history và kiểm tra đúng module/action.
   */
  getSyncJobStatus(jobId: string) {
    const job = this.bulkActionJobStore.getJobForAction({
      jobId,
      module: QUESTION_USAGE_JOB_MODULE,
      action: QUESTION_EXAM_HISTORY_SYNC_ACTION,
    });
    return this.bulkActionJobStore.toResponse(job);
  }

  private async executeSyncExamHistories(
    category: string,
    questionId: string,
    jobId?: string,
  ) {
    const question = await this.getQuestionInCategoryOrThrow(
      category,
      questionId,
    );
    const questionIdCandidates = this.buildQuestionIdCandidates(questionId);
    const snapshots = this.buildQuestionSnapshots(question);
    const histories = await this.examHistoryModel
      .find({ 'answers.questionId': { $in: questionIdCandidates } })
      .select('_id answers.questionId answers.questionSnapshot answers.questionStatus')
      .lean()
      .exec();

    const bulkOps: any[] = [];
    let matchedCount = 0;

    for (const history of histories as any[]) {
      let needsUpdate = false;
      const historyId = history._id;

      for (let i = 0; i < (history.answers || []).length; i++) {
        const answer = history.answers[i];
        if (!questionIdCandidates.map(c => String(c)).includes(String(answer.questionId))) continue;

        let isOutdated = true;
        let closestLang = 'vi';
        
        // Find if it matches perfectly with any translation
        for (const [lang, snap] of Object.entries(snapshots)) {
          if (!this.isSnapshotOutdated(answer.questionSnapshot, snap, answer.questionStatus, question.status)) {
            isOutdated = false;
            break;
          }
        }

        if (isOutdated) {
          needsUpdate = true;
          // Simple heuristic: if the old snapshot content matches the old vi content or just default to vi
          const updateSnapshot = snapshots[closestLang] || snapshots['vi'];
          bulkOps.push({
            updateOne: {
              filter: { _id: historyId, 'answers.questionId': answer.questionId },
              update: {
                $set: {
                  'answers.$.questionSnapshot': updateSnapshot,
                  'answers.$.questionStatus': question.status,
                },
              },
            },
          });
        }
      }
      if (needsUpdate) matchedCount++;
    }

    let modifiedCount = 0;
    if (bulkOps.length > 0) {
       const bulkResult = await this.examHistoryModel.bulkWrite(bulkOps);
       modifiedCount = bulkResult.modifiedCount ?? 0;
    }

    if (jobId) {
      this.bulkActionJobStore.updateProgress(jobId, {
        stage: 'completed',
        processed: modifiedCount,
        total: matchedCount,
      });
    }

    return {
      questionId,
      matchedHistories: matchedCount,
      modifiedHistories: modifiedCount,
    };
  }

  private async getQuestionInCategoryOrThrow(
    category: string,
    questionId: string,
  ): Promise<QuestionDocument> {
    const normalizedCategory =
      this.questionPayloadNormalizer.normalizeCategory(category);
    if (!Types.ObjectId.isValid(questionId)) {
      throw new NotFoundException('Không tìm thấy câu hỏi trong danh mục.');
    }

    const question = await this.questionRepository.findByCategoryAndId(
      normalizedCategory,
      questionId,
    );
    if (!question) {
      throw new NotFoundException('Không tìm thấy câu hỏi trong danh mục.');
    }
    return question;
  }

  private buildQuestionIdCandidates(questionId: string) {
    const normalizedId = String(questionId || '').trim();
    const candidates: Array<string | Types.ObjectId> = [normalizedId];
    if (Types.ObjectId.isValid(normalizedId)) {
      candidates.push(new Types.ObjectId(normalizedId));
    }
    return candidates;
  }

  private buildQuestionSnapshots(question: any): Record<string, any> {
    const snapshots: Record<string, any> = {};
    const translations = question.translations;
    if (!translations) return snapshots;

    const entries = translations instanceof Map ? Array.from(translations.entries()) : Object.entries(translations);
    const correctAnswerId = String(question.correctAnswerId || '').toUpperCase();

    for (const [lang, t] of entries) {
      const trans = t as any;
      snapshots[lang] = {
        content: trans.content || '',
        audioKey: trans.audioKey || '',
        options: (trans.answers || []).map((ans: any) => ({
          key: String(ans.id || ans.key || '').toUpperCase(),
          text: ans.text || '',
          isCorrect: String(ans.id || ans.key || '').toUpperCase() === correctAnswerId,
          audioKey: ans.audioKey || '',
        })),
        explanation: trans.explanation || '',
      };
    }
    return snapshots;
  }

  private isSnapshotOutdated(
    currentSnapshot: any,
    expectedSnapshot: any,
    currentStatus: unknown,
    expectedStatus: unknown,
  ): boolean {
    return (
      JSON.stringify(currentSnapshot || null) !==
        JSON.stringify(expectedSnapshot || null) ||
      String(currentStatus || '') !== String(expectedStatus || '')
    );
  }
}
