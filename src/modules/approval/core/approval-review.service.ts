import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BulkActionJob,
  BulkActionJobStoreService,
} from '../../../common/jobs/bulk-action-job-store.service';
import {
  ApprovalBulkMode,
  ChangeModule,
  ChangeOperation,
  ChangeStatus,
} from '../constants/approval.constants';
import { ApprovalActor } from '../contracts/approval-handler.interface';
import {
  ChangeRequestListQuery,
  ChangeRequestRepository,
} from '../repositories/change-request.repository';
import { ChangeRequestDocument } from '../schemas/change-request.schema';
import { ApprovalModuleRegistryService } from './approval-module-registry.service';

const APPROVAL_JOB_MODULE = 'approval';
const APPROVAL_APPROVE_ALL_ACTION = 'approve-all';

@Injectable()
export class ApprovalReviewService {
  private approveAllRunning = false;

  constructor(
    private readonly changeRequestRepository: ChangeRequestRepository,
    private readonly registry: ApprovalModuleRegistryService,
    private readonly jobStore: BulkActionJobStoreService,
  ) {}

  /**
   * Duyệt request và apply sang môi trường đích qua handler của module.
   */
  async approve(requestId: string, reviewer: ApprovalActor, reviewNote = '') {
    const normalizedReviewer = this.normalizeActor(reviewer);
    const request = await this.claimForApproval(
      requestId,
      ChangeStatus.PENDING,
      normalizedReviewer,
      reviewNote,
    );

    return this.applyClaimedRequest(request, normalizedReviewer);
  }

  /**
   * Thử apply lại request FAILED sau khi nguyên nhân lỗi nghiệp vụ đã được xử lý.
   */
  async retry(requestId: string, reviewer: ApprovalActor, reviewNote = '') {
    const normalizedReviewer = this.normalizeActor(reviewer);
    const request = await this.claimForApproval(
      requestId,
      ChangeStatus.FAILED,
      normalizedReviewer,
      reviewNote,
    );

    return this.applyClaimedRequest(request, normalizedReviewer);
  }

  /**
   * Từ chối request và rollback dữ liệu test qua handler của module.
   */
  async reject(requestId: string, reviewer: ApprovalActor, reviewNote = '') {
    const request = await this.changeRequestRepository.markRejectedIfStatusIn(
      this.normalizeRequestId(requestId),
      [ChangeStatus.PENDING, ChangeStatus.FAILED],
      this.buildReviewInfo(this.normalizeActor(reviewer), reviewNote),
    );
    if (!request) {
      throw new ConflictException(
        'Không thể từ chối request do trạng thái đã thay đổi.',
      );
    }

    try {
      const rollbackResult =
        (await this.buildSkippedRollbackForRejectedCreate(request)) ||
        (await this.registry.get(request.module).rollback(request));
      request.rollback = {
        attemptedAt: new Date(),
        rolledBackAt: new Date(),
        status: 'SUCCESS',
        rollbackResult,
        lastError: '',
      };
    } catch (error) {
      request.rollback = {
        attemptedAt: new Date(),
        rolledBackAt: null,
        status: 'FAILED',
        rollbackResult: null,
        lastError: this.getErrorMessage(error, 'Không thể rollback dữ liệu.'),
      };
    }

    await request.save();
    return request.toObject();
  }

  private async buildSkippedRollbackForRejectedCreate(
    request: ChangeRequestDocument,
  ): Promise<Record<string, unknown> | null> {
    const sourceRequest =
      await this.changeRequestRepository.findRejectedCreateRollbackDependency(
        request,
      );
    if (!sourceRequest) return null;

    return {
      skipped: true,
      reason:
        'Bỏ qua rollback vì dữ liệu test đã được xóa bởi request CREATE bị từ chối trước đó.',
      sourceRequestId: sourceRequest.requestId,
    };
  }

  /**
   * Chạy duyệt hàng loạt đồng bộ, phù hợp cho admin hoặc job nền gọi lại.
   */
  async approveAll(input: {
    reviewer: ApprovalActor;
    reviewNote?: string;
    mode?: ApprovalBulkMode;
    filter?: ChangeRequestListQuery;
  }) {
    this.ensureNoApproveAllRunning();
    this.approveAllRunning = true;

    try {
      return await this.executeApproveAll(input);
    } finally {
      this.approveAllRunning = false;
    }
  }

  /**
   * Tạo job nền cho approve-all để client có thể polling tiến độ.
   */
  startApproveAllJob(input: {
    reviewer: ApprovalActor;
    reviewNote?: string;
    mode?: ApprovalBulkMode;
    filter?: ChangeRequestListQuery;
  }) {
    this.ensureNoApproveAllRunning();
    this.approveAllRunning = true;

    const job = this.jobStore.createJob({
      module: APPROVAL_JOB_MODULE,
      action: APPROVAL_APPROVE_ALL_ACTION,
      metadata: {
        mode: this.normalizeBulkMode(input.mode),
        filter: this.normalizeBulkFilter(input.filter),
      },
    });

    setImmediate(() => void this.runApproveAllJob(job, input));
    return this.jobStore.toResponse(job);
  }

  getApproveAllJob(jobId: string) {
    return this.jobStore.toResponse(
      this.jobStore.getJobForAction({
        jobId,
        module: APPROVAL_JOB_MODULE,
        action: APPROVAL_APPROVE_ALL_ACTION,
      }),
    );
  }

  private async runApproveAllJob(
    job: BulkActionJob,
    input: {
      reviewer: ApprovalActor;
      reviewNote?: string;
      mode?: ApprovalBulkMode;
      filter?: ChangeRequestListQuery;
    },
  ): Promise<void> {
    this.jobStore.markRunning(job.jobId);
    try {
      const result = await this.executeApproveAll(input);
      this.jobStore.markCompleted(job.jobId, result);
    } catch (error) {
      this.jobStore.markFailed(job.jobId, {
        message: this.getErrorMessage(
          error,
          'Xử lý duyệt hàng loạt request thất bại.',
        ),
      });
    } finally {
      this.approveAllRunning = false;
    }
  }

  private async executeApproveAll(input: {
    reviewer: ApprovalActor;
    reviewNote?: string;
    mode?: ApprovalBulkMode;
    filter?: ChangeRequestListQuery;
  }) {
    const reviewer = this.normalizeActor(input.reviewer);
    const mode = this.normalizeBulkMode(input.mode);
    const filter = this.normalizeBulkFilter(input.filter);
    const requests =
      await this.changeRequestRepository.findBulkCandidates(filter);
    const shouldHaltOnError = mode === ApprovalBulkMode.STRICT;
    const results: Array<Record<string, unknown>> = [];

    for (const request of requests) {
      const requestId = String(request.requestId || '');
      try {
        const response =
          request.status === ChangeStatus.FAILED
            ? await this.retry(requestId, reviewer, input.reviewNote || '')
            : await this.approve(requestId, reviewer, input.reviewNote || '');

        results.push({
          requestId,
          status:
            response.status === ChangeStatus.APPLIED ? 'success' : 'failed',
          nextStatus: response.status,
          message:
            response.status === ChangeStatus.APPLIED
              ? 'Đã áp dụng thay đổi thành công.'
              : response.apply?.lastError || 'Áp dụng thay đổi thất bại.',
        });
      } catch (error) {
        results.push({
          requestId,
          status: 'failed',
          message: this.getErrorMessage(error, 'Không thể duyệt request.'),
        });
        if (shouldHaltOnError) break;
      }
    }

    return this.buildApproveAllResult({
      mode,
      filter,
      totalCandidates: requests.length,
      results,
    });
  }

  private async claimForApproval(
    requestId: string,
    expectedStatus: ChangeStatus,
    reviewer: ApprovalActor,
    reviewNote: string,
  ): Promise<ChangeRequestDocument> {
    const normalizedRequestId = this.normalizeRequestId(requestId);
    const currentRequest =
      await this.changeRequestRepository.findDocumentByRequestId(
        normalizedRequestId,
      );
    if (!currentRequest) {
      throw new NotFoundException('Không tìm thấy yêu cầu duyệt.');
    }
    await this.ensureNoBlockingPreviousRequests(currentRequest);

    const claimed = await this.changeRequestRepository.markApprovedIfStatus(
      normalizedRequestId,
      expectedStatus,
      this.buildReviewInfo(reviewer, reviewNote),
    );
    if (!claimed) {
      throw new ConflictException(
        'Không thể duyệt request do trạng thái đã thay đổi.',
      );
    }

    return claimed;
  }

  private async ensureNoBlockingPreviousRequests(
    request: ChangeRequestDocument,
  ): Promise<void> {
    const dependencyState =
      await this.changeRequestRepository.getDependencyState(request);
    if (!dependencyState.isBlocked) return;

    throw new ConflictException(dependencyState.reason);
  }

  private async applyClaimedRequest(
    request: ChangeRequestDocument,
    reviewer: ApprovalActor,
  ) {
    try {
      const applyResult = await this.registry
        .get(request.module)
        .apply(request);
      request.status = ChangeStatus.APPLIED;
      request.apply = {
        appliedAt: new Date(),
        appliedBy: reviewer,
        applyResult,
        lastError: '',
      };
    } catch (error) {
      request.status = ChangeStatus.FAILED;
      request.apply = {
        appliedAt: new Date(),
        appliedBy: reviewer,
        applyResult: null,
        lastError: this.getErrorMessage(error, 'Không thể áp dụng thay đổi.'),
      };
    }

    await request.save();
    return request.toObject();
  }

  private buildReviewInfo(reviewer: ApprovalActor, reviewNote = '') {
    return {
      reviewedBy: reviewer,
      reviewedAt: new Date(),
      reviewNote: String(reviewNote || '').trim(),
    };
  }

  private normalizeActor(actor: ApprovalActor): ApprovalActor {
    const id = String(actor?.id || '').trim();
    const username = String(actor?.username || '').trim();
    if (!id || !username) {
      throw new BadRequestException('Thiếu thông tin người duyệt.');
    }

    return {
      id,
      username,
      displayName: String(actor?.displayName || actor?.username || '').trim(),
      roles: Array.isArray(actor?.roles)
        ? actor.roles.map((role) => String(role || '').trim()).filter(Boolean)
        : [],
    };
  }

  private normalizeRequestId(requestId: string): string {
    const normalizedRequestId = String(requestId || '').trim();
    if (!normalizedRequestId) {
      throw new NotFoundException('Thiếu mã yêu cầu duyệt.');
    }

    return normalizedRequestId;
  }

  private normalizeBulkMode(mode?: ApprovalBulkMode): ApprovalBulkMode {
    return Object.values(ApprovalBulkMode).includes(mode as ApprovalBulkMode)
      ? (mode as ApprovalBulkMode)
      : ApprovalBulkMode.STRICT;
  }

  private normalizeBulkFilter(
    filter?: ChangeRequestListQuery,
  ): ChangeRequestListQuery {
    const status = filter?.status || ChangeStatus.PENDING;
    if (![ChangeStatus.PENDING, ChangeStatus.FAILED].includes(status)) {
      throw new ConflictException(
        'Duyệt hàng loạt chỉ hỗ trợ request PENDING hoặc FAILED.',
      );
    }

    return {
      status,
      module: this.normalizeEnum(ChangeModule, filter?.module),
      operation: this.normalizeEnum(ChangeOperation, filter?.operation),
      search: String(filter?.search || '').trim(),
      batchId: String(filter?.batchId || '').trim(),
    };
  }

  private normalizeEnum<T extends Record<string, string>>(
    enumType: T,
    value?: string,
  ): T[keyof T] | undefined {
    return Object.values(enumType).includes(value || '')
      ? (value as T[keyof T])
      : undefined;
  }

  private buildApproveAllResult(input: {
    mode: ApprovalBulkMode;
    filter: ChangeRequestListQuery;
    totalCandidates: number;
    results: Array<Record<string, unknown>>;
  }) {
    const success = input.results.filter(
      (item) => item.status === 'success',
    ).length;
    const failed = input.results.filter(
      (item) => item.status === 'failed',
    ).length;

    return {
      mode: input.mode,
      order: 'oldest_first',
      halted: input.mode === ApprovalBulkMode.STRICT && failed > 0,
      success,
      failed,
      skipped: Math.max(input.totalCandidates - input.results.length, 0),
      totalCandidates: input.totalCandidates,
      totalProcessed: input.results.length,
      filter: input.filter,
      results: input.results,
    };
  }

  private ensureNoApproveAllRunning(): void {
    if (this.approveAllRunning) {
      throw new ConflictException(
        'Đang có tác vụ duyệt hàng loạt chạy. Vui lòng thử lại sau.',
      );
    }
  }

  private getErrorMessage(error: unknown, fallback: string): string {
    return error instanceof Error && error.message ? error.message : fallback;
  }
}
