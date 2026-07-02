import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';

interface QuestionImportPreviewRecord {
  previewId: string;
  category: string;
  sourceFileName: string;
  selectedSheet: string;
  results: any[];
  importQueue: any[];
  summary: Record<string, number>;
  createdAt: number;
  expiresAt: number;
}

@Injectable()
export class QuestionImportPreviewStoreService {
  private readonly previews = new Map<string, QuestionImportPreviewRecord>();

  constructor(private readonly configService: ConfigService) {}

  /**
   * Lưu kết quả quét import tạm thời để bước confirm không cần đọc lại file.
   */
  save(
    input: Omit<
      QuestionImportPreviewRecord,
      'previewId' | 'createdAt' | 'expiresAt'
    >,
  ) {
    this.cleanupExpired();

    const now = Date.now();
    const previewId = randomUUID();
    const record: QuestionImportPreviewRecord = {
      ...input,
      previewId,
      createdAt: now,
      expiresAt: now + this.getTtlMs(),
    };
    this.previews.set(previewId, record);
    return record;
  }

  /**
   * Đọc preview theo id và category, tránh confirm nhầm dữ liệu của category khác.
   */
  getOrThrow(category: string, previewId: string): QuestionImportPreviewRecord {
    this.cleanupExpired();

    const record = this.previews.get(String(previewId || '').trim());
    if (!record || record.category !== category) {
      throw new NotFoundException(
        'Không tìm thấy phiên import hoặc phiên import đã hết hạn.',
      );
    }
    return record;
  }

  remove(previewId: string): void {
    this.previews.delete(String(previewId || '').trim());
  }

  private cleanupExpired(): void {
    const now = Date.now();
    for (const [previewId, record] of this.previews.entries()) {
      if (record.expiresAt <= now) this.previews.delete(previewId);
    }
  }

  private getTtlMs(): number {
    const ttlMs = this.configService.get<number>(
      'dictionary.importPreviewTtlMs',
    );
    return Number.isFinite(ttlMs) && Number(ttlMs) > 0
      ? Number(ttlMs)
      : 30 * 60 * 1000;
  }
}
