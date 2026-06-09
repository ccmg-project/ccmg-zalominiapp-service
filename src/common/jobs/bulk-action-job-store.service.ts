import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';

export enum BulkActionJobStatus {
  QUEUED = 'queued',
  RUNNING = 'running',
  COMPLETED = 'completed',
  FAILED = 'failed',
}

export interface BulkActionProgress {
  stage: string;
  processed: number;
  total: number;
  percent: number;
  detail?: Record<string, unknown> | null;
}

export interface BulkActionJob {
  jobId: string;
  module: string;
  action: string;
  status: BulkActionJobStatus;
  metadata: Record<string, unknown>;
  progress: BulkActionProgress;
  result: unknown;
  error: unknown;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
}

const DEFAULT_BULK_ACTION_JOB_TTL_MS = 60 * 60 * 1000;

@Injectable()
export class BulkActionJobStoreService {
  private readonly jobs = new Map<string, BulkActionJob>();

  constructor(private readonly configService: ConfigService) {}

  /**
   * Tạo job nền với TTL để tránh giữ dữ liệu trong bộ nhớ quá lâu.
   */
  createJob(input: {
    module: string;
    action: string;
    metadata?: Record<string, unknown>;
    ttlMs?: number;
  }): BulkActionJob {
    this.cleanupExpiredJobs();

    const now = Date.now();
    const job: BulkActionJob = {
      jobId: randomUUID(),
      module: input.module,
      action: input.action,
      status: BulkActionJobStatus.QUEUED,
      metadata: input.metadata || {},
      progress: {
        stage: 'queued',
        processed: 0,
        total: 0,
        percent: 0,
      },
      result: null,
      error: null,
      createdAt: now,
      updatedAt: now,
      expiresAt: now + (input.ttlMs || this.getDefaultTtlMs()),
    };

    this.jobs.set(job.jobId, job);
    return job;
  }

  /**
   * Lấy job theo id, tự loại bỏ job hết hạn trước khi trả dữ liệu.
   */
  getJob(jobId: string): BulkActionJob {
    this.cleanupExpiredJobs();

    const job = this.jobs.get(jobId);
    if (!job) {
      throw new NotFoundException('Không tìm thấy job hoặc job đã hết hạn.');
    }

    return job;
  }

  /**
   * Lấy job đúng module/action để tránh polling nhầm job của nghiệp vụ khác.
   */
  getJobForAction(input: {
    jobId: string;
    module: string;
    action: string;
  }): BulkActionJob {
    const job = this.getJob(input.jobId);
    if (job.module !== input.module || job.action !== input.action) {
      throw new NotFoundException(
        'Job không hợp lệ cho thao tác đang yêu cầu.',
      );
    }

    return job;
  }

  /**
   * Đánh dấu job đang chạy để frontend polling biết trạng thái hiện tại.
   */
  markRunning(jobId: string): BulkActionJob {
    const job = this.getJob(jobId);
    job.status = BulkActionJobStatus.RUNNING;
    job.progress.stage = 'running';
    job.updatedAt = Date.now();
    return job;
  }

  /**
   * Cập nhật tiến độ xử lý cho job nền.
   */
  updateProgress(jobId: string, progress: Partial<BulkActionProgress>): void {
    const job = this.getJob(jobId);
    const total = Number(progress.total ?? job.progress.total ?? 0);
    const processed = Number(progress.processed ?? job.progress.processed ?? 0);
    const percent =
      progress.percent ??
      (total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0);

    job.progress = {
      stage: progress.stage || job.progress.stage,
      processed,
      total,
      percent,
      detail: progress.detail ?? job.progress.detail ?? null,
    };
    job.updatedAt = Date.now();
  }

  /**
   * Hoàn tất job và lưu kết quả để client lấy lại.
   */
  markCompleted(jobId: string, result: unknown): void {
    const job = this.getJob(jobId);
    job.status = BulkActionJobStatus.COMPLETED;
    job.progress.stage = 'completed';
    job.progress.percent = 100;
    job.result = result;
    job.updatedAt = Date.now();
  }

  /**
   * Cập nhật result cho các bước hậu xử lý, ví dụ commit audio sau khi job đã hoàn tất.
   */
  updateResult(jobId: string, result: unknown): void {
    const job = this.getJob(jobId);
    job.result = result;
    job.updatedAt = Date.now();
  }

  /**
   * Đánh dấu thất bại, giữ message lỗi để frontend hiển thị.
   */
  markFailed(jobId: string, error: unknown): void {
    const job = this.getJob(jobId);
    job.status = BulkActionJobStatus.FAILED;
    job.progress.stage = 'failed';
    job.error = error;
    job.updatedAt = Date.now();
  }

  /**
   * Chuẩn hóa response job, tránh trả Map/object nội bộ.
   */
  toResponse(job: BulkActionJob) {
    return {
      jobId: job.jobId,
      module: job.module,
      action: job.action,
      status: job.status,
      metadata: job.metadata,
      progress: job.progress,
      result: job.result,
      error: job.error,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      expiresAt: job.expiresAt,
    };
  }

  /**
   * Dọn job hết hạn mỗi khi thao tác để không cần cron riêng.
   */
  private cleanupExpiredJobs(): void {
    const now = Date.now();
    for (const [jobId, job] of this.jobs.entries()) {
      if (job.expiresAt <= now) {
        this.jobs.delete(jobId);
      }
    }
  }

  /**
   * Lấy TTL mặc định từ config để các job bulk có thể điều chỉnh theo môi trường.
   */
  private getDefaultTtlMs(): number {
    const ttlMs = this.configService.get<number>(
      'jobs.bulkAction.defaultTtlMs',
    );
    return Number.isFinite(ttlMs) && Number(ttlMs) > 0
      ? Number(ttlMs)
      : DEFAULT_BULK_ACTION_JOB_TTL_MS;
  }
}
