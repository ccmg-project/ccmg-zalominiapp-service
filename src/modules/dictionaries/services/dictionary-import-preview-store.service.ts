import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';

export interface DictionaryImportPreviewPayload {
  importQueue: DictionaryImportQueueItem[];
  results: DictionaryImportRowResult[];
  selectedSheet: string;
  summary: DictionaryImportPreviewSummary;
  sourceFileName?: string;
}

export interface DictionaryImportPreview extends DictionaryImportPreviewPayload {
  previewId: string;
  createdAt: number;
  expiresAt: number;
}

export interface DictionaryImportQueueItem {
  rowIndex: number;
  stt: string;
  action: 'create' | 'update';
  targetId: string;
  payload: {
    term: string;
    definition: string;
  };
}

export interface DictionaryImportRowResult {
  rowIndex: number;
  stt: string;
  status: 'ok' | 'warning' | 'skip' | 'error';
  message: string;
}

export interface DictionaryImportPreviewSummary {
  total: number;
  valid: number;
  savable: number;
  createReady: number;
  updateReady: number;
  warnings: number;
  skipped: number;
  errors: number;
}

const DEFAULT_IMPORT_PREVIEW_TTL_MS = 30 * 60 * 1000;

@Injectable()
export class DictionaryImportPreviewStoreService {
  private readonly previews = new Map<string, DictionaryImportPreview>();

  constructor(private readonly configService: ConfigService) {}

  /**
   * Lưu phiên quét import tạm thời để bước confirm dùng lại đúng dữ liệu đã kiểm tra.
   */
  save(payload: DictionaryImportPreviewPayload): {
    previewId: string;
    expiresAt: number;
  } {
    this.cleanupExpiredPreviews();

    const previewId = randomUUID();
    const now = Date.now();
    const expiresAt = now + this.getPreviewTtlMs();
    this.previews.set(previewId, {
      ...payload,
      previewId,
      createdAt: now,
      expiresAt,
    });

    return { previewId, expiresAt };
  }

  /**
   * Lấy phiên quét còn hiệu lực, trả lỗi rõ ràng nếu người dùng confirm quá hạn.
   */
  getOrThrow(previewId: string): DictionaryImportPreview {
    this.cleanupExpiredPreviews();

    const preview = this.previews.get(previewId);
    if (!preview) {
      throw new NotFoundException(
        'Phiên quét import không còn hiệu lực. Vui lòng quét lại file.',
      );
    }

    return preview;
  }

  /**
   * Xóa phiên quét sau khi confirm thành công hoặc gặp lỗi cuối luồng.
   */
  remove(previewId: string): void {
    this.previews.delete(previewId);
  }

  /**
   * Dọn các phiên quét hết hạn để bộ nhớ không tăng theo thời gian.
   */
  private cleanupExpiredPreviews(): void {
    const now = Date.now();
    for (const [previewId, preview] of this.previews.entries()) {
      if (!preview.expiresAt || preview.expiresAt <= now) {
        this.previews.delete(previewId);
      }
    }
  }

  /**
   * Lấy TTL từ config và luôn có fallback để preview không hết hạn ngay khi cấu hình sai.
   */
  private getPreviewTtlMs(): number {
    const ttlMs = this.configService.get<number>(
      'dictionary.importPreviewTtlMs',
    );
    return Number.isFinite(ttlMs) && Number(ttlMs) > 0
      ? Number(ttlMs)
      : DEFAULT_IMPORT_PREVIEW_TTL_MS;
  }
}
