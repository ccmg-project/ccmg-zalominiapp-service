import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  APPROVAL_CONNECTION_NAME,
  ChangeBatchType,
  ChangeModule,
  ChangeOperation,
  ChangeStatus,
} from '../constants/approval.constants';
import { ApprovalActor } from '../contracts/approval-handler.interface';
import {
  ChangeRequest,
  ChangeRequestDocument,
} from '../schemas/change-request.schema';

export interface ChangeRequestListQuery {
  page?: number;
  limit?: number;
  status?: ChangeStatus;
  module?: ChangeModule;
  operation?: ChangeOperation;
  batchId?: string;
  search?: string;
}

export interface ChangeRequestStatusCounts {
  totalRequests: number;
  pendingCount: number;
  appliedCount: number;
  rejectedCount: number;
  failedCount: number;
}

export interface ChangeRequestDependencyState {
  isBlocked: boolean;
  blockingRequestId: string;
  reason: string;
}

export interface CreateChangeRequestInput {
  requestId: string;
  idempotencyKey: string;
  module: ChangeModule;
  operation: ChangeOperation;
  status: ChangeStatus;
  category: string;
  topicId: string;
  targetId: string;
  batchId: string;
  batchType: ChangeBatchType | '';
  batchOrder: number;
  batchStt: string;
  targetLabel: string;
  summary: string;
  payload: Record<string, unknown> | null;
  preview: {
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
    changedFields?: string[];
  };
  requestedBy: ApprovalActor;
  staging: {
    testTargetId: string;
    stagedAt: Date | null;
  };
}

@Injectable()
export class ChangeRequestRepository {
  constructor(
    @InjectModel(ChangeRequest.name, APPROVAL_CONNECTION_NAME)
    private readonly changeRequestModel: Model<ChangeRequestDocument>,
  ) {}

  /**
   * Tạo request sau khi dữ liệu test đã được stage thành công.
   */
  async create(input: CreateChangeRequestInput) {
    return this.changeRequestModel.create(input);
  }

  /**
   * Lấy danh sách request phục vụ màn hình quản trị approval.
   */
  async findPaginated(query: ChangeRequestListQuery) {
    const page = this.normalizePositiveNumber(query.page, 1);
    const limit = Math.min(this.normalizePositiveNumber(query.limit, 20), 100);
    const filter = this.buildFilter(query);
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.changeRequestModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.changeRequestModel.countDocuments(filter).exec(),
    ]);

    return {
      items: await this.appendDependencyState(items),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  /**
   * Lấy chi tiết request và báo lỗi rõ khi requestId không tồn tại.
   */
  async findByRequestId(requestId: string) {
    const request = await this.changeRequestModel
      .findOne({ requestId: this.normalizeText(requestId) })
      .lean()
      .exec();
    if (!request) {
      throw new NotFoundException('Không tìm thấy yêu cầu duyệt.');
    }

    return this.appendDependencyStateToItem(request);
  }

  /**
   * Lấy document để các service có thể cập nhật trạng thái atomically.
   */
  async findDocumentByRequestId(requestId: string) {
    return this.changeRequestModel
      .findOne({ requestId: this.normalizeText(requestId) })
      .exec();
  }

  /**
   * Lấy danh sách request ứng viên để duyệt hàng loạt theo thứ tự ổn định.
   */
  async findBulkCandidates(query: ChangeRequestListQuery) {
    return this.changeRequestModel
      .find(this.buildFilter(query))
      .sort({ batchId: 1, batchOrder: 1, createdAt: 1, _id: 1 })
      .exec();
  }

  /**
   * Lấy toàn bộ request thuộc một lô theo thứ tự trong file import.
   */
  async findByBatchId(batchId: string) {
    return this.changeRequestModel
      .find({ batchId: this.normalizeText(batchId) })
      .sort({ batchOrder: 1, createdAt: 1, _id: 1 })
      .exec();
  }

  /**
   * Gắn trạng thái phụ thuộc để FE biết request nào đang bị chặn trước khi bấm duyệt.
   */
  async appendDependencyState<T extends object>(
    items: T[],
  ): Promise<Array<T & { dependencyState: ChangeRequestDependencyState }>> {
    return Promise.all(
      items.map((item) => this.appendDependencyStateToItem(item)),
    );
  }

  /**
   * Tính dependency state từ cùng logic đang dùng khi approve để response và xử lý thống nhất.
   */
  async appendDependencyStateToItem<T extends object>(
    item: T,
  ): Promise<T & { dependencyState: ChangeRequestDependencyState }> {
    return {
      ...item,
      dependencyState: await this.getDependencyState(
        item as unknown as ChangeRequestDocument,
      ),
    };
  }

  /**
   * Trả về trạng thái block dạng dữ liệu, không throw, phù hợp cho màn hình danh sách/chi tiết.
   */
  async getDependencyState(
    request: ChangeRequestDocument,
  ): Promise<ChangeRequestDependencyState> {
    const blockingRequest = await this.findBlockingPreviousRequest(request);
    if (!blockingRequest) {
      return { isBlocked: false, blockingRequestId: '', reason: '' };
    }

    return {
      isBlocked: true,
      blockingRequestId: this.normalizeText(blockingRequest.requestId),
      reason: this.buildBlockingReason(blockingRequest),
    };
  }

  /**
   * Đếm trạng thái request theo lô để tính trạng thái tổng của import batch.
   */
  async countStatusByBatchId(
    batchId: string,
  ): Promise<ChangeRequestStatusCounts> {
    const normalizedBatchId = this.normalizeText(batchId);
    const [totalRequests, groupedStatus] = await Promise.all([
      this.changeRequestModel.countDocuments({ batchId: normalizedBatchId }),
      this.changeRequestModel
        .aggregate<{ _id: ChangeStatus; count: number }>([
          { $match: { batchId: normalizedBatchId } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ])
        .exec(),
    ]);

    const groupedMap = new Map(
      groupedStatus.map((item) => [item._id, Number(item.count) || 0]),
    );

    return {
      totalRequests,
      pendingCount:
        (groupedMap.get(ChangeStatus.PENDING) || 0) +
        (groupedMap.get(ChangeStatus.APPROVED) || 0),
      appliedCount: groupedMap.get(ChangeStatus.APPLIED) || 0,
      rejectedCount: groupedMap.get(ChangeStatus.REJECTED) || 0,
      failedCount: groupedMap.get(ChangeStatus.FAILED) || 0,
    };
  }

  /**
   * Tìm request cũ hơn có thể làm lệch thứ tự apply của cùng module/target.
   */
  async findBlockingPreviousRequest(request: ChangeRequestDocument) {
    const targetId = String(
      request.staging?.testTargetId || request.targetId || '',
    ).trim();
    const overlappingQuestionIds = this.extractBulkQuestionIds(request);
    if (!targetId && overlappingQuestionIds.length === 0) return null;

    const sameTargetFilter = this.buildSameTargetFilter(
      request,
      targetId,
      overlappingQuestionIds,
    );

    const blockingRequest = await this.changeRequestModel
      .findOne({
        ...sameTargetFilter,
        status: {
          $in: [
            ChangeStatus.PENDING,
            ChangeStatus.APPROVED,
            ChangeStatus.FAILED,
          ],
        },
      })
      .sort({ createdAt: 1 })
      .lean()
      .exec();
    if (blockingRequest) return blockingRequest;

    const appliedDeleteRequest = await this.changeRequestModel
      .findOne({
        ...sameTargetFilter,
        operation: ChangeOperation.DELETE,
        status: ChangeStatus.APPLIED,
      })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
    if (appliedDeleteRequest) return appliedDeleteRequest;

    return this.changeRequestModel
      .findOne({
        ...sameTargetFilter,
        status: ChangeStatus.REJECTED,
        'rollback.status': 'FAILED',
      })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
  }

  /**
   * Tìm request CREATE đã bị reject và rollback thành công cho cùng bản ghi test.
   */
  async findRejectedCreateRollbackDependency(request: ChangeRequestDocument) {
    if (
      ![ChangeOperation.UPDATE, ChangeOperation.DELETE].includes(
        request.operation,
      )
    ) {
      return null;
    }

    const targetId = String(
      request.staging?.testTargetId || request.targetId || '',
    ).trim();
    if (!targetId) return null;

    return this.changeRequestModel
      .findOne({
        _id: { $ne: request._id },
        module: request.module,
        operation: ChangeOperation.CREATE,
        status: ChangeStatus.REJECTED,
        'rollback.status': 'SUCCESS',
        createdAt: { $lt: request.createdAt || new Date() },
        $or: [{ targetId }, { 'staging.testTargetId': targetId }],
      })
      .sort({ createdAt: -1, _id: -1 })
      .lean()
      .exec();
  }

  /**
   * Tìm request CREATE mới nhất của một bản ghi test để resolve dữ liệu phụ thuộc khi apply module khác.
   */
  async findLatestCreateRequestByTarget(input: {
    module: ChangeModule;
    targetId: string;
    statuses: ChangeStatus[];
  }) {
    const targetId = this.normalizeText(input.targetId);
    if (!targetId) return null;

    return this.changeRequestModel
      .findOne({
        module: input.module,
        operation: ChangeOperation.CREATE,
        status: { $in: input.statuses },
        $or: [{ targetId }, { 'staging.testTargetId': targetId }],
      })
      .sort({ createdAt: -1, _id: -1 })
      .lean()
      .exec();
  }

  /**
   * Claim request bằng điều kiện status để chỉ một tiến trình được apply.
   */
  async markApprovedIfStatus(
    requestId: string,
    expectedStatus: ChangeStatus,
    review: {
      reviewedBy: ApprovalActor;
      reviewedAt: Date;
      reviewNote: string;
    },
  ) {
    return this.changeRequestModel
      .findOneAndUpdate(
        { requestId: this.normalizeText(requestId), status: expectedStatus },
        { $set: { status: ChangeStatus.APPROVED, review } },
        { new: true },
      )
      .exec();
  }

  /**
   * Từ chối theo danh sách status hợp lệ để tránh reject nhầm request đã apply.
   */
  async markRejectedIfStatusIn(
    requestId: string,
    statuses: ChangeStatus[],
    review: {
      reviewedBy: ApprovalActor;
      reviewedAt: Date;
      reviewNote: string;
    },
  ) {
    return this.changeRequestModel
      .findOneAndUpdate(
        { requestId: this.normalizeText(requestId), status: { $in: statuses } },
        { $set: { status: ChangeStatus.REJECTED, review } },
        { new: true },
      )
      .exec();
  }

  buildFilter(query: ChangeRequestListQuery): Record<string, unknown> {
    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;
    if (query.module) filter.module = query.module;
    if (query.operation) filter.operation = query.operation;
    if (query.batchId) filter.batchId = this.normalizeText(query.batchId);

    const search = this.normalizeText(query.search);
    if (search) {
      const regex = new RegExp(this.escapeRegex(search), 'i');
      filter.$or = [
        { requestId: { $regex: regex } },
        { targetId: { $regex: regex } },
        { targetLabel: { $regex: regex } },
        { summary: { $regex: regex } },
        { 'requestedBy.username': { $regex: regex } },
      ];
    }

    return filter;
  }

  private buildSameTargetFilter(
    request: ChangeRequestDocument,
    targetId: string,
    overlappingQuestionIds: string[],
  ): Record<string, unknown> {
    const directTargetFilters = [
      targetId ? { targetId } : null,
      targetId ? { 'staging.testTargetId': targetId } : null,
      request.targetId ? { targetId: request.targetId } : null,
      request.staging?.testTargetId
        ? { 'staging.testTargetId': request.staging.testTargetId }
        : null,
    ].filter(Boolean) as Record<string, unknown>[];

    const bulkQuestionFilters = overlappingQuestionIds.flatMap((questionId) => [
      { 'payload.sourceQuestionIds': questionId },
      { 'payload.items.questionId': questionId },
      { 'payload.items.id': questionId },
      { 'payload.updates.questionId': questionId },
      { 'payload.updates.id': questionId },
      { 'payload.deletes.questionId': questionId },
      { 'payload.deletes.id': questionId },
    ]);

    return {
      _id: { $ne: request._id },
      module: request.module,
      createdAt: { $lt: request.createdAt || new Date() },
      $or: [...directTargetFilters, ...bulkQuestionFilters],
    };
  }

  private extractBulkQuestionIds(request: ChangeRequestDocument): string[] {
    if (request.module !== ChangeModule.QUESTION) return [];

    const payload = request.payload || {};
    const values: unknown[] = [];
    if (Array.isArray(payload.sourceQuestionIds)) {
      values.push(...payload.sourceQuestionIds);
    }

    for (const key of ['items', 'updates', 'deletes']) {
      const items = payload[key];
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        values.push(item?.questionId, item?.id);
      }
    }

    return Array.from(
      new Set(values.map((value) => this.normalizeText(value)).filter(Boolean)),
    );
  }

  private buildBlockingReason(blockingRequest: object): string {
    const source = blockingRequest as {
      requestId?: unknown;
      operation?: ChangeOperation;
      status?: ChangeStatus;
      rollback?: { status?: string };
    };
    const requestId = this.normalizeText(source.requestId);
    if (
      source.operation === ChangeOperation.DELETE &&
      source.status === ChangeStatus.APPLIED
    ) {
      return `Dữ liệu đã bị xóa bởi request trước đó (${requestId}).`;
    }

    if (
      source.status === ChangeStatus.REJECTED &&
      source.rollback?.status === 'FAILED'
    ) {
      return `Request trước đó (${requestId}) đã bị từ chối nhưng rollback test thất bại.`;
    }

    return `Bị chặn bởi request trước đó (${requestId}) chưa hoàn tất.`;
  }

  private normalizePositiveNumber(value: unknown, fallback: number): number {
    const parsedValue = Number(value);
    return Number.isInteger(parsedValue) && parsedValue > 0
      ? parsedValue
      : fallback;
  }

  private normalizeText(value: unknown): string {
    return String(value || '').trim();
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
