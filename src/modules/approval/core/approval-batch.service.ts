import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  BulkActionJob,
  BulkActionJobStoreService,
} from '../../../common/jobs/bulk-action-job-store.service';
import {
  ApprovalBulkMode,
  ChangeBatchType,
  ChangeModule,
  ChangeStatus,
  ImportBatchStatus,
} from '../constants/approval.constants';
import { ApprovalActor } from '../contracts/approval-handler.interface';
import {
  ChangeRequestRepository,
  ChangeRequestStatusCounts,
} from '../repositories/change-request.repository';
import { ImportBatchRepository } from '../repositories/import-batch.repository';
import { ImportBatchSummary } from '../schemas/import-batch.schema';
import { ApprovalReviewService } from './approval-review.service';

const APPROVAL_BATCH_JOB_MODULE = 'approval-import-batch';
const APPROVAL_BATCH_JOB_ACTION = 'batch-action';

export enum ApprovalBatchAction {
  APPROVE_ALL = 'approve-all',
  REJECT_ALL = 'reject-all',
  APPROVE_SELECTED = 'approve-selected',
  REJECT_SELECTED = 'reject-selected',
}

@Injectable()
export class ApprovalBatchService {
  constructor(
    private readonly importBatchRepository: ImportBatchRepository,
    private readonly changeRequestRepository: ChangeRequestRepository,
    private readonly approvalReviewService: ApprovalReviewService,
    private readonly jobStore: BulkActionJobStoreService,
  ) {}

  /**
   * Tạo lô import câu hỏi để các request con có cùng batchId.
   */
  async createQuestionImportBatch(input: {
    category?: string;
    fileName?: string;
    sheetName?: string;
    createdBy: ApprovalActor;
    summary?: Partial<ImportBatchSummary>;
  }) {
    return this.importBatchRepository.create({
      batchId: randomUUID(),
      module: ChangeModule.QUESTION,
      batchType: ChangeBatchType.IMPORT_QUESTION,
      category: input.category,
      fileName: input.fileName,
      sheetName: input.sheetName,
      createdBy: input.createdBy,
      summary: input.summary,
    });
  }

  /**
   * Tạo lô import từ điển để tách riêng metadata batch khỏi từng request.
   */
  async createDictionaryImportBatch(input: {
    category?: string;
    fileName?: string;
    sheetName?: string;
    createdBy: ApprovalActor;
    summary?: Partial<ImportBatchSummary>;
  }) {
    return this.importBatchRepository.create({
      batchId: randomUUID(),
      module: ChangeModule.DICTIONARY,
      batchType: ChangeBatchType.IMPORT_DICTIONARY,
      category: input.category,
      fileName: input.fileName,
      sheetName: input.sheetName,
      createdBy: input.createdBy,
      summary: input.summary,
    });
  }

  /**
   * Cập nhật summary từ import service sau khi đã tạo request theo lô.
   */
  async setImportBatchSummary(
    batchId: string,
    summary: Partial<ImportBatchSummary>,
  ) {
    const batch =
      await this.importBatchRepository.findDocumentByBatchId(batchId);
    const refreshedSummary = {
      ...this.importBatchRepository.normalizeSummary(batch.summary),
      ...this.importBatchRepository.normalizeSummary(summary),
    };
    return this.refreshBatchStatus(batch.batchId, refreshedSummary);
  }

  /**
   * Lấy danh sách lô duyệt, tương ứng API import-batches của BE cũ.
   */
  async listBatches(
    query: Parameters<ImportBatchRepository['findPaginated']>[0],
  ) {
    return this.importBatchRepository.findPaginated(query);
  }

  /**
   * Lấy chi tiết lô kèm danh sách request con theo đúng thứ tự import.
   */
  async getBatchDetail(batchId: string) {
    const batch =
      await this.importBatchRepository.findDocumentByBatchId(batchId);
    const refreshedBatch = await this.refreshBatchStatus(batch.batchId);
    const requests = await this.changeRequestRepository.findByBatchId(
      batch.batchId,
    );
    const requestItems =
      await this.changeRequestRepository.appendDependencyState(
        requests.map(
          (request) => request.toObject() as unknown as Record<string, unknown>,
        ),
      );

    return {
      ...refreshedBatch,
      requests: requestItems,
    };
  }

  /**
   * Tạo job nền để duyệt/từ chối lô lớn mà không giữ HTTP request quá lâu.
   */
  async startBatchActionJob(input: {
    batchId: string;
    action: ApprovalBatchAction;
    reviewer: ApprovalActor;
    reviewNote?: string;
    mode?: ApprovalBulkMode;
    requestIds?: string[];
  }) {
    const batch = await this.importBatchRepository.findDocumentByBatchId(
      input.batchId,
    );
    const requests = await this.changeRequestRepository.findByBatchId(
      batch.batchId,
    );
    const requestIds = this.normalizeSelectedRequestIds(input.requestIds);

    if (this.isSelectedAction(input.action)) {
      this.validateSelectedRequestIds(requests, requestIds);
    }

    const job = this.jobStore.createJob({
      module: APPROVAL_BATCH_JOB_MODULE,
      action: APPROVAL_BATCH_JOB_ACTION,
      metadata: {
        batchId: batch.batchId,
        action: input.action,
        mode: this.normalizeMode(input.mode),
        requestIds,
      },
    });

    setImmediate(() => void this.runBatchActionJob(job, input));
    return this.jobStore.toResponse(job);
  }

  /**
   * Lấy trạng thái job theo batchId để tránh client polling nhầm job của lô khác.
   */
  getBatchActionJob(batchId: string, jobId: string) {
    const job = this.jobStore.getJobForAction({
      jobId,
      module: APPROVAL_BATCH_JOB_MODULE,
      action: APPROVAL_BATCH_JOB_ACTION,
    });
    if (job.metadata?.batchId !== this.normalizeText(batchId)) {
      throw new BadRequestException('Job không thuộc lô duyệt đang yêu cầu.');
    }

    return this.jobStore.toResponse(job);
  }

  private async runBatchActionJob(
    job: BulkActionJob,
    input: {
      batchId: string;
      action: ApprovalBatchAction;
      reviewer: ApprovalActor;
      reviewNote?: string;
      mode?: ApprovalBulkMode;
      requestIds?: string[];
    },
  ): Promise<void> {
    this.jobStore.markRunning(job.jobId);
    try {
      const result = await this.processBatchAction(input, job.jobId);
      this.jobStore.markCompleted(job.jobId, result);
    } catch (error) {
      this.jobStore.markFailed(job.jobId, {
        message: this.getErrorMessage(error, 'Xử lý lô duyệt thất bại.'),
      });
    }
  }

  private async processBatchAction(
    input: {
      batchId: string;
      action: ApprovalBatchAction;
      reviewer: ApprovalActor;
      reviewNote?: string;
      mode?: ApprovalBulkMode;
      requestIds?: string[];
    },
    jobId: string,
  ) {
    const batch = await this.importBatchRepository.findDocumentByBatchId(
      input.batchId,
    );
    const requests = await this.changeRequestRepository.findByBatchId(
      batch.batchId,
    );
    const selectedRequestIds = this.isSelectedAction(input.action)
      ? new Set(this.normalizeSelectedRequestIds(input.requestIds))
      : null;
    const actionableRequests = requests.filter((request) => {
      if (!this.isActionableStatus(request.status)) return false;
      if (!selectedRequestIds) return true;
      return selectedRequestIds.has(request.requestId);
    });
    const shouldHaltOnError =
      this.normalizeMode(input.mode) === ApprovalBulkMode.STRICT &&
      this.isApproveAction(input.action);
    const results: Array<Record<string, unknown>> = [];

    // TỐI ƯU HÓA: Phân nhóm các request độc lập để chạy song song (Parallel Processing)
    // Các request sửa cùng 1 targetId sẽ vào cùng 1 nhóm và chạy tuần tự.
    // Các nhóm khác nhau sẽ chạy song song với concurrency limit = 5.
    const chains = new Map<string, typeof actionableRequests>();
    for (const request of actionableRequests) {
      const key =
        request.targetId || request.staging?.testTargetId || request.requestId;
      if (!chains.has(key)) {
        chains.set(key, []);
      }
      chains.get(key)!.push(request);
    }

    const chainValues = Array.from(chains.values());
    const CONCURRENCY_LIMIT = 5;

    const processChain = async (chain: typeof actionableRequests) => {
      for (const request of chain) {
        if (shouldHaltOnError && results.some((r) => r.status === 'failed')) {
          break; // Dừng nhánh hiện tại nếu ở STRICT mode và đã có lỗi
        }

        const requestId = request.requestId;
        try {
          const response = await this.executeActionOnRequest({
            action: input.action,
            requestId,
            reviewer: input.reviewer,
            reviewNote: input.reviewNote || '',
            currentStatus: request.status,
          });
          results.push({
            requestId,
            status:
              response.status === ChangeStatus.APPLIED ||
              response.status === ChangeStatus.REJECTED
                ? 'success'
                : 'failed',
            nextStatus: response.status,
            message:
              response.status === ChangeStatus.APPLIED
                ? 'Đã áp dụng thay đổi thành công.'
                : 'Đã xử lý request thành công.',
          });
        } catch (error) {
          results.push({
            requestId,
            status: 'failed',
            message: this.getErrorMessage(error, 'Xử lý request thất bại.'),
          });
        }

        this.jobStore.updateProgress(jobId, {
          stage: 'processing',
          processed: results.length,
          total: actionableRequests.length,
        });
      }
    };

    for (let i = 0; i < chainValues.length; i += CONCURRENCY_LIMIT) {
      if (shouldHaltOnError && results.some((r) => r.status === 'failed')) {
        break;
      }
      const chunk = chainValues.slice(i, i + CONCURRENCY_LIMIT);
      await Promise.all(chunk.map((chain) => processChain(chain)));
    }

    const processedSet = new Set(results.map((item) => item.requestId));
    if (shouldHaltOnError) {
      actionableRequests
        .map((request) => request.requestId)
        .filter((requestId) => !processedSet.has(requestId))
        .forEach((requestId) => {
          results.push({
            requestId,
            status: 'skipped',
            message: 'Bị bỏ qua do chế độ strict đã dừng ở lỗi trước đó.',
          });
        });
    }

    const refreshedBatch = await this.refreshBatchStatus(batch.batchId);
    return {
      batch: refreshedBatch,
      operation: this.buildOperationResult(results, shouldHaltOnError),
    };
  }

  private async executeActionOnRequest(input: {
    action: ApprovalBatchAction;
    requestId: string;
    reviewer: ApprovalActor;
    reviewNote: string;
    currentStatus: ChangeStatus;
  }) {
    if (this.isApproveAction(input.action)) {
      return input.currentStatus === ChangeStatus.FAILED
        ? this.approvalReviewService.retry(
            input.requestId,
            input.reviewer,
            input.reviewNote,
          )
        : this.approvalReviewService.approve(
            input.requestId,
            input.reviewer,
            input.reviewNote,
          );
    }

    return this.approvalReviewService.reject(
      input.requestId,
      input.reviewer,
      input.reviewNote,
    );
  }

  private async refreshBatchStatus(
    batchId: string,
    summaryPatch?: Partial<ImportBatchSummary>,
  ) {
    const batch =
      await this.importBatchRepository.findDocumentByBatchId(batchId);
    const counts = await this.changeRequestRepository.countStatusByBatchId(
      batch.batchId,
    );
    const status = this.deriveBatchStatus(counts);
    const summary = {
      ...this.importBatchRepository.normalizeSummary(batch.summary),
      ...summaryPatch,
      pendingCount: counts.pendingCount,
      appliedCount: counts.appliedCount,
      rejectedCount: counts.rejectedCount,
      failedCount: counts.failedCount,
    };

    return this.importBatchRepository.saveStatusAndSummary(
      batch,
      status,
      summary,
    );
  }

  private deriveBatchStatus(
    counts: ChangeRequestStatusCounts,
  ): ImportBatchStatus {
    if (counts.totalRequests <= 0) return ImportBatchStatus.PENDING_ALL;
    if (counts.pendingCount > 0) {
      return counts.pendingCount === counts.totalRequests
        ? ImportBatchStatus.PENDING_ALL
        : ImportBatchStatus.PENDING_PARTIAL;
    }
    if (counts.appliedCount === counts.totalRequests) {
      return ImportBatchStatus.APPLIED_ALL;
    }
    if (counts.rejectedCount === counts.totalRequests) {
      return ImportBatchStatus.REJECTED_ALL;
    }
    return ImportBatchStatus.PARTIAL_DONE;
  }

  private validateSelectedRequestIds(
    requests: Array<{ requestId: string; status: ChangeStatus }>,
    selectedRequestIds: string[],
  ): void {
    if (!selectedRequestIds.length) {
      throw new BadRequestException('Danh sách request đang trống.');
    }

    const requestMap = new Map(
      requests.map((request) => [request.requestId, request]),
    );
    const invalidRequestId = selectedRequestIds.find(
      (requestId) => !requestMap.has(requestId),
    );
    if (invalidRequestId) {
      throw new BadRequestException(
        `Request ${invalidRequestId} không thuộc lô duyệt này.`,
      );
    }

    const notActionableRequestId = selectedRequestIds.find((requestId) => {
      const request = requestMap.get(requestId);
      return !request || !this.isActionableStatus(request.status);
    });
    if (notActionableRequestId) {
      throw new BadRequestException(
        `Request ${notActionableRequestId} đã được xử lý trước đó.`,
      );
    }
  }

  private normalizeSelectedRequestIds(requestIds: unknown): string[] {
    return Array.from(
      new Set(
        (Array.isArray(requestIds) ? requestIds : [])
          .map((requestId) => this.normalizeText(requestId))
          .filter(Boolean),
      ),
    );
  }

  private normalizeMode(mode?: ApprovalBulkMode): ApprovalBulkMode {
    return Object.values(ApprovalBulkMode).includes(mode as ApprovalBulkMode)
      ? (mode as ApprovalBulkMode)
      : ApprovalBulkMode.BEST_EFFORT;
  }

  private buildOperationResult(
    results: Array<Record<string, unknown>>,
    shouldHaltOnError: boolean,
  ) {
    const success = results.filter((item) => item.status === 'success').length;
    const failed = results.filter((item) => item.status === 'failed').length;
    const skipped = results.filter((item) => item.status === 'skipped').length;

    return {
      halted: shouldHaltOnError && failed > 0,
      success,
      failed,
      skipped,
      total: results.length,
      results,
    };
  }

  private isSelectedAction(action: ApprovalBatchAction): boolean {
    return [
      ApprovalBatchAction.APPROVE_SELECTED,
      ApprovalBatchAction.REJECT_SELECTED,
    ].includes(action);
  }

  private isApproveAction(action: ApprovalBatchAction): boolean {
    return [
      ApprovalBatchAction.APPROVE_ALL,
      ApprovalBatchAction.APPROVE_SELECTED,
    ].includes(action);
  }

  private isActionableStatus(status: ChangeStatus): boolean {
    return [ChangeStatus.PENDING, ChangeStatus.FAILED].includes(status);
  }

  private normalizeText(value: unknown): string {
    return String(value || '').trim();
  }

  private getErrorMessage(error: unknown, fallback: string): string {
    return error instanceof Error && error.message ? error.message : fallback;
  }
}
