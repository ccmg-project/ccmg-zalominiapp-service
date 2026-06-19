import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  APPROVAL_CONNECTION_NAME,
  ChangeBatchType,
  ChangeModule,
  ImportBatchStatus,
} from '../constants/approval.constants';
import { ApprovalActor } from '../contracts/approval-handler.interface';
import {
  ImportBatch,
  ImportBatchDocument,
  ImportBatchSummary,
} from '../schemas/import-batch.schema';

export interface ImportBatchListQuery {
  page?: number;
  limit?: number;
  status?: ImportBatchStatus;
  module?: ChangeModule;
  batchType?: ChangeBatchType;
  search?: string;
}

export interface CreateImportBatchInput {
  batchId: string;
  module: ChangeModule;
  batchType: ChangeBatchType;
  category?: string;
  fileName?: string;
  sheetName?: string;
  createdBy: ApprovalActor;
  summary?: Partial<ImportBatchSummary>;
}

const DEFAULT_BATCH_SUMMARY: ImportBatchSummary = {
  total: 0,
  createCount: 0,
  updateCount: 0,
  warningCount: 0,
  errorCount: 0,
  skippedCount: 0,
  pendingCount: 0,
  appliedCount: 0,
  rejectedCount: 0,
  failedCount: 0,
};

@Injectable()
export class ImportBatchRepository {
  constructor(
    @InjectModel(ImportBatch.name, APPROVAL_CONNECTION_NAME)
    private readonly importBatchModel: Model<ImportBatchDocument>,
  ) {}

  /**
   * Tạo metadata lô import để nhóm các request approval cùng nguồn file.
   */
  async create(input: CreateImportBatchInput) {
    return this.importBatchModel.create({
      batchId: this.normalizeText(input.batchId),
      module: input.module,
      batchType: input.batchType,
      category: this.normalizeText(input.category),
      fileName: this.normalizeText(input.fileName),
      sheetName: this.normalizeText(input.sheetName),
      createdBy: input.createdBy,
      status: ImportBatchStatus.PENDING_ALL,
      summary: this.normalizeSummary(input.summary),
    });
  }

  /**
   * Lấy danh sách lô duyệt phục vụ màn hình quản trị.
   */
  async findPaginated(query: ImportBatchListQuery) {
    const page = this.normalizePositiveNumber(query.page, 1);
    const limit = Math.min(this.normalizePositiveNumber(query.limit, 20), 100);
    const filter = this.buildFilter(query);
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.importBatchModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.importBatchModel.countDocuments(filter).exec(),
    ]);

    return {
      items: items.map((item) => this.normalizeBatchRecord(item)),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  /**
   * Lấy document theo batchId để service có thể cập nhật summary/status.
   */
  async findDocumentByBatchId(batchId: string) {
    const normalizedBatchId = this.normalizeText(batchId);
    if (!normalizedBatchId) {
      throw new NotFoundException('Thiếu mã lô duyệt.');
    }

    const batch = await this.importBatchModel
      .findOne({ batchId: normalizedBatchId })
      .exec();
    if (!batch) {
      throw new NotFoundException('Không tìm thấy lô duyệt.');
    }

    this.normalizeBatchDocument(batch);
    return batch;
  }

  /**
   * Cập nhật summary/status sau khi request trong lô được duyệt hoặc từ chối.
   */
  async saveStatusAndSummary(
    batch: ImportBatchDocument,
    status: ImportBatchStatus,
    summary: Partial<ImportBatchSummary>,
  ) {
    const normalizedSummary = this.normalizeSummary({
      ...this.normalizeSummary(batch.summary),
      ...summary,
    });

    // Cập nhật bằng atomic update để chỉ ghi các trường thay đổi sau khi dữ liệu đã được migrate chuẩn.
    const updatedBatch = await this.importBatchModel
      .findOneAndUpdate(
        { batchId: batch.batchId },
        {
          $set: {
            status,
            summary: normalizedSummary,
          },
        },
        { new: true, runValidators: true }
      )
      .lean()
      .exec();

    if (!updatedBatch) {
      throw new NotFoundException('Không tìm thấy lô duyệt.');
    }

    return this.normalizeBatchRecord(updatedBatch);
  }

  normalizeSummary(
    summary?: Partial<ImportBatchSummary> | null,
  ): ImportBatchSummary {
    const source = summary || {};
    return {
      total: this.normalizeNonNegativeNumber(source.total),
      createCount: this.normalizeNonNegativeNumber(source.createCount),
      updateCount: this.normalizeNonNegativeNumber(source.updateCount),
      warningCount: this.normalizeNonNegativeNumber(source.warningCount),
      errorCount: this.normalizeNonNegativeNumber(source.errorCount),
      skippedCount: this.normalizeNonNegativeNumber(source.skippedCount),
      pendingCount: this.normalizeNonNegativeNumber(source.pendingCount),
      appliedCount: this.normalizeNonNegativeNumber(source.appliedCount),
      rejectedCount: this.normalizeNonNegativeNumber(source.rejectedCount),
      failedCount: this.normalizeNonNegativeNumber(source.failedCount),
    };
  }

  private buildFilter(
    query: ImportBatchListQuery,
  ): Record<string, unknown> {
    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;
    if (query.module) filter.module = query.module;
    if (query.batchType) filter.batchType = query.batchType;

    const search = this.normalizeText(query.search);
    if (search) {
      const regex = new RegExp(this.escapeRegex(search), 'i');
      filter.$or = [
        { batchId: { $regex: regex } },
        { fileName: { $regex: regex } },
        { sheetName: { $regex: regex } },
        { category: { $regex: regex } },
        { 'createdBy.username': { $regex: regex } },
        { 'createdBy.displayName': { $regex: regex } },
      ];
    }

    return filter;
  }

  private normalizePositiveNumber(value: unknown, fallback: number): number {
    const parsedValue = Number(value);
    return Number.isInteger(parsedValue) && parsedValue > 0
      ? parsedValue
      : fallback;
  }

  private normalizeNonNegativeNumber(value: unknown, fallback = 0): number {
    const parsedValue = Number(value);
    return Number.isFinite(parsedValue) && parsedValue >= 0
      ? parsedValue
      : fallback;
  }

  private normalizeText(value: unknown): string {
    return String(value || '').trim();
  }

  private normalizeBatchDocument(batch: ImportBatchDocument): void {
    // Summary được chuẩn hóa số để các phép cộng/trừ trạng thái luôn ổn định.
    batch.summary = this.normalizeSummary(batch.summary);
  }

  private normalizeBatchRecord<T extends Record<string, any>>(record: T): T {
    return {
      ...record,
      summary: this.normalizeSummary(record.summary),
    };
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
