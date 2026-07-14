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
      [ChangeStatus.PENDING],
      normalizedReviewer,
      reviewNote,
    );

    return this.applyClaimedRequest(request, normalizedReviewer);
  }

  /**
   * Thử apply lại request FAILED hoặc APPROVED bị kẹt sau khi nguyên nhân lỗi đã được xử lý.
   */
  async retry(requestId: string, reviewer: ApprovalActor, reviewNote = '') {
    const normalizedReviewer = this.normalizeActor(reviewer);
    const request = await this.claimForApproval(
      requestId,
      [ChangeStatus.FAILED, ChangeStatus.APPROVED],
      normalizedReviewer,
      reviewNote,
    );

    return this.applyClaimedRequest(request, normalizedReviewer);
  }

  /**
   * Từ chối request và rollback dữ liệu test qua handler của module.
   */
  async reject(requestId: string, reviewer: ApprovalActor, reviewNote = '') {
    const normalizedRequestId = this.normalizeRequestId(requestId);
    const request =
      await this.changeRequestRepository.transitionStatusWithReview(
        normalizedRequestId,
        [ChangeStatus.PENDING, ChangeStatus.FAILED],
        ChangeStatus.REJECTED,
        this.buildReviewInfo(this.normalizeActor(reviewer), reviewNote),
      );
    if (!request) {
      // Reject có thể đã được xử lý ở request trước đó; trả về trạng thái hiện tại để thao tác idempotent.
      const existingRequest =
        await this.changeRequestRepository.findDocumentByRequestId(
          normalizedRequestId,
        );
      if (existingRequest?.status === ChangeStatus.REJECTED) {
        return existingRequest.toObject();
      }

      throw new ConflictException(
        'Không thể từ chối request do trạng thái đã thay đổi.',
      );
    }

    let rollback;
    try {
      const rollbackResult =
        (await this.buildSkippedRollbackForRejectedCreate(request)) ||
        (await this.registry.get(request.module).rollback(request));
      rollback = {
        attemptedAt: new Date(),
        rolledBackAt: new Date(),
        status: 'SUCCESS',
        rollbackResult,
        lastError: '',
      };
    } catch (error) {
      rollback = {
        attemptedAt: new Date(),
        rolledBackAt: null,
        status: 'FAILED',
        rollbackResult: null,
        lastError: this.getErrorMessage(error, 'Không thể rollback dữ liệu.'),
      };
    }

    // Chỉ cập nhật phần rollback sau khi đã claim REJECTED để tránh lỗi save toàn bộ document làm API trả 500 dù trạng thái đã đổi.
    const updatedRequest =
      await this.changeRequestRepository.updateRollbackInfo(
        normalizedRequestId,
        rollback,
      );
    return (updatedRequest || request).toObject();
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
      const result = await this.executeApproveAll(input, job.jobId);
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

  private async executeApproveAll(
    input: {
      reviewer: ApprovalActor;
      reviewNote?: string;
      mode?: ApprovalBulkMode;
      filter?: ChangeRequestListQuery;
    },
    jobId?: string,
  ) {
    const reviewer = this.normalizeActor(input.reviewer);
    const mode = this.normalizeBulkMode(input.mode);
    const filter = this.normalizeBulkFilter(input.filter);
    const requests =
      await this.changeRequestRepository.findBulkCandidates(filter);
    const shouldHaltOnError = mode === ApprovalBulkMode.STRICT;
    const results: Array<Record<string, unknown>> = [];

    // Ghi nhận tổng số candidate để frontend hiển thị tiến độ thật của job nền.
    if (jobId) {
      this.jobStore.updateProgress(jobId, {
        stage: 'processing',
        processed: 0,
        total: requests.length,
      });
    }

    // TỐI ƯU HÓA: Phân nhóm các request độc lập để chạy song song (Parallel Processing)
    // Các request sửa cùng 1 targetId sẽ vào cùng 1 nhóm và chạy tuần tự.
    // Các nhóm khác nhau sẽ chạy song song với concurrency limit = 5.
    const chains = new Map<string, typeof requests>();
    for (const request of requests) {
      const key =
        request.targetId || request.staging?.testTargetId || request.requestId;
      if (!chains.has(key)) {
        chains.set(key, []);
      }
      chains.get(key)!.push(request);
    }

    const chainValues = Array.from(chains.values());
    const CONCURRENCY_LIMIT = 5;

    const processChain = async (chain: typeof requests) => {
      for (const request of chain) {
        if (shouldHaltOnError && results.some((r) => r.status === 'failed')) {
          break; // Dừng nhánh hiện tại nếu ở STRICT mode và đã có lỗi
        }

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
        }

        if (jobId) {
          this.jobStore.updateProgress(jobId, {
            stage: 'processing',
            processed: results.length,
            total: requests.length,
          });
        }
      }
    };

    for (let i = 0; i < chainValues.length; i += CONCURRENCY_LIMIT) {
      if (shouldHaltOnError && results.some((r) => r.status === 'failed')) {
        break;
      }
      const chunk = chainValues.slice(i, i + CONCURRENCY_LIMIT);
      await Promise.all(chunk.map((chain) => processChain(chain)));
    }

    if (shouldHaltOnError && results.some((item) => item.status === 'failed')) {
      const processedRequestIds = new Set(
        results.map((item) => String(item.requestId || '')),
      );
      requests
        .map((request) => String(request.requestId || ''))
        .filter((requestId) => requestId && !processedRequestIds.has(requestId))
        .forEach((requestId) => {
          results.push({
            requestId,
            status: 'skipped',
            message:
              'Bị bỏ qua do chế độ strict đã dừng ở request lỗi trước đó.',
          });
        });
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
    expectedStatuses: ChangeStatus[],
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

    const claimed =
      await this.changeRequestRepository.transitionStatusWithReview(
        normalizedRequestId,
        expectedStatuses,
        ChangeStatus.APPROVED,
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
    let nextStatus: ChangeStatus.APPLIED | ChangeStatus.FAILED;
    let applyInfo;

    try {
      const applyResult = await this.registry
        .get(request.module)
        .apply(request);
      nextStatus = ChangeStatus.APPLIED;
      applyInfo = {
        appliedAt: new Date(),
        appliedBy: reviewer,
        applyResult,
        lastError: '',
      };
    } catch (error) {
      nextStatus = ChangeStatus.FAILED;
      applyInfo = {
        appliedAt: new Date(),
        appliedBy: reviewer,
        applyResult: null,
        lastError: this.getErrorMessage(error, 'Không thể áp dụng thay đổi.'),
      };
    }

    // Ghi kết quả apply bằng update riêng để request không kẹt ở APPROVED khi document có field ngoài schema.
    const updatedRequest = await this.changeRequestRepository.updateApplyInfo(
      request.requestId,
      nextStatus,
      applyInfo,
    );

    if (!updatedRequest) {
      throw new ConflictException(
        'Không thể cập nhật kết quả apply do trạng thái request đã thay đổi.',
      );
    }

    return updatedRequest.toObject();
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
    const skipped = input.results.filter(
      (item) => item.status === 'skipped',
    ).length;

    return {
      mode: input.mode,
      order: 'oldest_first',
      halted: input.mode === ApprovalBulkMode.STRICT && failed > 0,
      success,
      failed,
      skipped,
      totalCandidates: input.totalCandidates,
      totalProcessed: input.results.length - skipped,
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
