import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import { DictionaryRepository } from '../repositories/dictionary.repository';
import { CreateDictionaryRequestDto } from '../dto/create-dictionary.request.dto';
import { UpdateDictionaryRequestDto } from '../dto/update-dictionary.request.dto';
import { QueryDictionaryRequestDto } from '../dto/query-dictionary.request.dto';
import { BulkAutoAnnotateDictionaryRequestDto } from '../dto/bulk-auto-annotate-dictionary.request.dto';
import {
  normalizeMultilineContent,
  normalizeQuestionContent,
  sanitizeId,
} from '../../../common/utils/text-sanitizer.util';
import { Dictionary, DictionaryDocument } from '../schemas/dictionary.schema';
import type { QuestionLanguage } from 'src/modules/questions/public-api';
import {
  AnnotationSyncSummary,
  DictionaryAnnotationService,
} from './dictionary-annotation.service';
import {
  BulkActionJobStatus,
  BulkActionJobStoreService,
  type BulkActionProgress,
} from '../../../common/jobs/bulk-action-job-store.service';
import {
  DICTIONARY_BULK_AUTO_ANNOTATE_ACTION,
  DICTIONARY_BULK_JOB_MODULE,
  DICTIONARY_IMPORT_CONFIRM_ACTION,
} from '../constants/dictionary-approval-actions.constant';
import {
  ChangeBatchType,
  ChangeModule,
  ChangeOperation,
  ApprovalActor,
  ApprovalBatchService,
  ApprovalModuleToggleService,
  ApprovalRequestService,
} from 'src/modules/approval/public-api';
import {
  DictionaryImportPreviewStoreService,
  DictionaryImportPreview,
  DictionaryImportRowResult,
} from './dictionary-import-preview-store.service';
import { DictionaryImportParserService } from './dictionary-import-parser.service';

interface DictionaryApprovalBatchOptions {
  batchId?: string;
  batchOrder?: number;
  batchStt?: string;
}

interface DictionaryImportConfirmOptions {
  onProgress?: (progress: Partial<BulkActionProgress>) => void | Promise<void>;
}

@Injectable()
export class DictionaryService {
  private readonly importConfirmJobsByPreviewId = new Map<string, string>();

  constructor(
    private readonly dictionaryRepository: DictionaryRepository,
    private readonly dictionaryAnnotationService: DictionaryAnnotationService,
    private readonly importPreviewStore: DictionaryImportPreviewStoreService,
    private readonly importParser: DictionaryImportParserService,
    private readonly jobStore: BulkActionJobStoreService,
    private readonly approvalToggle: ApprovalModuleToggleService,
    private readonly approvalRequestService: ApprovalRequestService,
    private readonly approvalBatchService: ApprovalBatchService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Lấy danh sách thuật ngữ có phân trang và tìm kiếm.
   */
  async findAll(query: QueryDictionaryRequestDto) {
    return this.dictionaryRepository.findAll({
      page: query.page,
      limit: query.limit,
      search: query.search,
    });
  }

  /**
   * Lấy chi tiết một thuật ngữ theo id.
   */
  async findOne(id: string): Promise<DictionaryResponse> {
    const dictionary = await this.getExistingDictionary(id);
    return this.mapToResponse(dictionary);
  }

  /**
   * Kiểm tra thuật ngữ đã tồn tại hay chưa, dùng cho form quản trị validate realtime.
   */
  async checkDuplicate(
    term: string,
    excludeId?: string,
  ): Promise<{ exists: boolean }> {
    const normalizedTerm = normalizeQuestionContent(term);
    if (!normalizedTerm) return { exists: false };
    if (excludeId && !Types.ObjectId.isValid(excludeId)) {
      throw new BadRequestException('ID loại trừ không hợp lệ.');
    }

    const exists = await this.dictionaryRepository.existsByTerm(
      normalizedTerm,
      excludeId,
    );
    return { exists };
  }

  /**
   * Tạo thuật ngữ mới và chạy sync annotation nếu bật auto annotate.
   */
  async create(
    dto: CreateDictionaryRequestDto,
    approvalActor?: ApprovalActor,
    batchOptions?: DictionaryApprovalBatchOptions,
  ) {
    const payload = this.normalizeCreatePayload(dto);
    if (payload.translations) {
      for (const lang of Object.keys(payload.translations)) {
        if (payload.translations[lang]?.term) {
          await this.ensureUniqueTerm(payload.translations[lang].term);
        }
      }
    }

    if (this.shouldQueueApproval()) {
      return this.createApprovalRequest({
        operation: ChangeOperation.CREATE,
        payload: { ...payload },
        approvalActor,
        batchOptions,
      });
    }

    const created = await this.dictionaryRepository.create(payload);
    const autoAnnotationSync = created.autoAnnotateEnabled
      ? await this.dictionaryAnnotationService.syncOne({
          dictionaryId: sanitizeId(created._id),
          translations: this.objectFromMap(created.translations),
          enabled: true,
        })
      : null;

    return {
      ...this.mapToResponse(created),
      autoAnnotationSync,
    };
  }

  /**
   * Cập nhật thuật ngữ, chỉ sync annotation khi term hoặc trạng thái auto annotate thay đổi.
   */
  async update(
    id: string,
    dto: UpdateDictionaryRequestDto,
    approvalActor?: ApprovalActor,
    batchOptions?: DictionaryApprovalBatchOptions,
  ) {
    const existing = await this.getExistingDictionary(id);
    const payload = this.normalizeUpdatePayload(dto);
    if (Object.keys(payload).length === 0) {
      throw new BadRequestException('Cần ít nhất 1 trường để cập nhật.');
    }

    if (payload.translations) {
      for (const lang of Object.keys(payload.translations)) {
        const newTerm = (payload.translations as any)[lang]?.term;
        const oldTerm = existing.translations?.get(
          lang as QuestionLanguage,
        )?.term;
        if (newTerm && newTerm !== oldTerm) {
          await this.ensureUniqueTerm(newTerm, id);
        }
      }
    }

    if (this.shouldQueueApproval()) {
      return this.createApprovalRequest({
        operation: ChangeOperation.UPDATE,
        targetId: id,
        payload: { ...payload },
        approvalActor,
        batchOptions,
      });
    }

    const updated = await this.dictionaryRepository.updateById(id, payload);
    if (!updated) {
      throw new NotFoundException('Không tìm thấy từ điển.');
    }

    let termChanged = false;
    if (payload.translations) {
      for (const lang of Object.keys(payload.translations)) {
        const newTerm = (payload.translations as any)[lang]?.term;
        const oldTerm = existing.translations?.get(
          lang as QuestionLanguage,
        )?.term;
        if (newTerm && newTerm !== oldTerm) {
          termChanged = true;
          break;
        }
      }
    }
    const autoFlagChanged =
      payload.autoAnnotateEnabled !== undefined &&
      Boolean(payload.autoAnnotateEnabled) !==
        Boolean(existing.autoAnnotateEnabled);
    const shouldSync =
      autoFlagChanged ||
      (termChanged &&
        (Boolean(existing.autoAnnotateEnabled) ||
          Boolean(updated.autoAnnotateEnabled)));
    const autoAnnotationSync = shouldSync
      ? await this.dictionaryAnnotationService.syncOne({
          dictionaryId: id,
          translations: this.objectFromMap(updated.translations),
          enabled: Boolean(updated.autoAnnotateEnabled),
        })
      : null;

    return {
      ...this.mapToResponse(updated),
      autoAnnotationSync,
    };
  }

  /**
   * Xóa thuật ngữ và gỡ toàn bộ annotation/marker liên quan trong question và essay.
   */
  async remove(id: string, approvalActor?: ApprovalActor) {
    this.ensureValidObjectId(id);
    await this.getExistingDictionary(id);

    if (this.shouldQueueApproval()) {
      return this.createApprovalRequest({
        operation: ChangeOperation.DELETE,
        targetId: id,
        payload: { deleted: true },
        approvalActor,
      });
    }

    const deleted = await this.dictionaryRepository.deleteById(id);
    if (!deleted) {
      throw new NotFoundException('Không tìm thấy từ điển.');
    }

    const cleanup =
      await this.dictionaryAnnotationService.cleanupByDictionaryId(id);
    return {
      id: sanitizeId(deleted._id),
      cleanup,
    };
  }

  /**
   * Tạo job nền để bật/tắt auto annotate cho nhiều thuật ngữ.
   */
  async startBulkAutoAnnotateJob(
    dto: BulkAutoAnnotateDictionaryRequestDto,
    approvalActor?: ApprovalActor,
  ) {
    const dictionaryIds = this.normalizeDictionaryIds(dto.dictionaryIds);
    const enabled = Boolean(dto.enabled);

    const job = this.jobStore.createJob({
      module: DICTIONARY_BULK_JOB_MODULE,
      action: DICTIONARY_BULK_AUTO_ANNOTATE_ACTION,
      metadata: {
        dictionaryIds,
        enabled,
      },
    });

    void this.runBulkAutoAnnotateJob(job.jobId, dictionaryIds, enabled);
    return {
      mode: 'async',
      ...this.jobStore.toResponse(job),
    };
  }

  /**
   * Lấy trạng thái job bulk auto annotate để frontend polling.
   */
  getBulkAutoAnnotateJobStatus(jobId: string) {
    const job = this.jobStore.getJobForAction({
      jobId,
      module: DICTIONARY_BULK_JOB_MODULE,
      action: DICTIONARY_BULK_AUTO_ANNOTATE_ACTION,
    });
    return this.jobStore.toResponse(job);
  }

  /**
   * Tạo file Excel mẫu để admin nhập danh sách thuật ngữ đúng cấu trúc.
   */
  generateImportTemplate(): { fileName: string; buffer: Buffer } {
    return this.importParser.generateTemplate();
  }

  /**
   * Quét file import, trả preview để người dùng kiểm tra trước khi ghi DB.
   */
  async previewImportFromSpreadsheet(input: {
    fileBuffer: Buffer;
    sheetName?: string;
    sourceFileName?: string;
  }) {
    const scanned = await this.importParser.scanFromSpreadsheet(
      input.fileBuffer,
      input.sheetName || '',
    );
    const { previewId, expiresAt } = this.importPreviewStore.save({
      importQueue: scanned.importQueue,
      results: scanned.results,
      selectedSheet: scanned.selectedSheet,
      summary: scanned.summary,
      sourceFileName: sanitizeId(input.sourceFileName),
    });

    return {
      previewId,
      expiresAt,
      selectedSheet: scanned.selectedSheet,
      availableSheets: scanned.availableSheets,
      summary: scanned.summary,
      results: scanned.results,
    };
  }

  /**
   * Lấy thông tin ngắn của preview, phục vụ bước approval batch ở giai đoạn sau.
   */
  getImportPreviewInfo(previewId: string) {
    const normalizedPreviewId = sanitizeId(previewId);
    if (!normalizedPreviewId) {
      throw new BadRequestException('Thiếu mã phiên quét import.');
    }

    const preview = this.importPreviewStore.getOrThrow(normalizedPreviewId);
    return {
      previewId: normalizedPreviewId,
      selectedSheet: sanitizeId(preview.selectedSheet),
      sourceFileName: sanitizeId(preview.sourceFileName),
      summary: {
        total: Number(preview.summary.total || 0),
        createCount: Number(preview.summary.createReady || 0),
        updateCount: Number(preview.summary.updateReady || 0),
        warningCount: Number(preview.summary.warnings || 0),
        errorCount: Number(preview.summary.errors || 0),
        skippedCount: Number(preview.summary.skipped || 0),
      },
    };
  }

  /**
   * Quyết định confirm import chạy trực tiếp hay chạy nền theo yêu cầu client và ngưỡng dữ liệu.
   */
  shouldRunImportConfirmAsync(previewId: string, requestedAsync?: boolean) {
    if (requestedAsync === true) return true;
    if (requestedAsync === false) return false;

    const normalizedPreviewId = sanitizeId(previewId);
    if (!normalizedPreviewId) {
      throw new BadRequestException('Thiếu mã phiên quét import.');
    }

    const preview = this.importPreviewStore.getOrThrow(normalizedPreviewId);
    const threshold = this.getImportConfirmAsyncThreshold();
    return threshold > 0 && preview.importQueue.length >= threshold;
  }

  /**
   * Tạo job nền cho bước confirm import, trả về job hiện có nếu cùng preview đang xử lý.
   */
  async startImportConfirmJob(
    previewId: string,
    approvalActor?: ApprovalActor,
  ) {
    const normalizedPreviewId = sanitizeId(previewId);
    if (!normalizedPreviewId) {
      throw new BadRequestException('Thiếu mã phiên quét import.');
    }

    const existingJob = this.getActiveImportConfirmJob(normalizedPreviewId);
    if (existingJob) {
      return {
        mode: 'async',
        ...this.jobStore.toResponse(existingJob),
      };
    }

    const preview = this.importPreviewStore.getOrThrow(normalizedPreviewId);
    const job = this.jobStore.createJob({
      module: DICTIONARY_BULK_JOB_MODULE,
      action: DICTIONARY_IMPORT_CONFIRM_ACTION,
      metadata: {
        previewId: normalizedPreviewId,
        sourceFileName: sanitizeId(preview.sourceFileName),
        selectedSheet: sanitizeId(preview.selectedSheet),
        totalRows: preview.importQueue.length,
      },
    });

    this.importConfirmJobsByPreviewId.set(normalizedPreviewId, job.jobId);
    void this.runImportConfirmJob(
      job.jobId,
      normalizedPreviewId,
      approvalActor,
    );

    return {
      mode: 'async',
      ...this.jobStore.toResponse(job),
    };
  }

  /**
   * Lấy trạng thái job confirm import để frontend polling theo đúng module/action.
   */
  getImportConfirmJobStatus(jobId: string) {
    const job = this.jobStore.getJobForAction({
      jobId,
      module: DICTIONARY_BULK_JOB_MODULE,
      action: DICTIONARY_IMPORT_CONFIRM_ACTION,
    });
    return this.jobStore.toResponse(job);
  }

  /**
   * Xác nhận import trực tiếp vào DB sau khi preview hợp lệ.
   */
  async confirmImportFromSpreadsheet(
    previewId: string,
    approvalActor?: ApprovalActor,
    options: DictionaryImportConfirmOptions = {},
  ) {
    const normalizedPreviewId = sanitizeId(previewId);
    if (!normalizedPreviewId) {
      throw new BadRequestException('Thiếu mã phiên quét import.');
    }

    const preview = this.importPreviewStore.getOrThrow(normalizedPreviewId);
    const results = preview.results.map((item) => ({ ...item }));
    const resultByRowIndex = new Map(
      results.map((item) => [item.rowIndex, item]),
    );
    const approvalBatch = this.shouldQueueApproval()
      ? await this.createDictionaryImportBatch(preview, approvalActor)
      : null;
    const existingMap =
      await this.importParser.buildExistingDictionaryMapByTerm();
    const seenTerms = new Set<string>();
    let imported = 0;
    let created = 0;
    let updated = 0;
    let queued = 0;
    let processed = 0;

    await this.notifyImportConfirmProgress(options, {
      stage: 'preparing',
      processed: 0,
      total: preview.importQueue.length,
      detail: {
        sourceFileName: sanitizeId(preview.sourceFileName),
        selectedSheet: sanitizeId(preview.selectedSheet),
      },
    });

    for (const item of preview.importQueue) {
      processed += 1;
      const resultItem = resultByRowIndex.get(item.rowIndex);
      const action = item.action === 'update' ? 'update' : 'create';
      const payload: any = {
        translations: item.payload.translations || {},
      };
      const termVi = normalizeQuestionContent(payload.translations?.vi?.term);
      const definitionVi = normalizeMultilineContent(
        payload.translations?.vi?.definition,
      );
      const termKey = this.buildDuplicateKey(termVi);

      if (!termVi || !definitionVi) {
        this.markImportResult(
          resultItem,
          'error',
          'Dữ liệu thuật ngữ không hợp lệ khi xác nhận import.',
        );
        await this.notifyImportConfirmProgress(options, {
          stage: 'confirming',
          processed,
          total: preview.importQueue.length,
          detail: { created, updated, queued, imported },
        });
        continue;
      }
      if (seenTerms.has(termKey)) {
        this.markImportResult(
          resultItem,
          'error',
          'Thuật ngữ bị trùng trong phiên xác nhận import.',
        );
        await this.notifyImportConfirmProgress(options, {
          stage: 'confirming',
          processed,
          total: preview.importQueue.length,
          detail: { created, updated, queued, imported },
        });
        continue;
      }
      seenTerms.add(termKey);

      const existing = existingMap.get(termKey) || null;
      try {
        if (action === 'update') {
          const targetId = sanitizeId(item.targetId || existing?.id);
          if (!targetId) {
            throw new NotFoundException(
              'Không tìm thấy thuật ngữ đích để cập nhật.',
            );
          }
          if (existing && existing.definition === definitionVi) {
            this.markImportResult(
              resultItem,
              'skip',
              'Nội dung không đổi, bỏ qua cập nhật.',
            );
            continue;
          }

          const updateResult = await this.update(
            targetId,
            payload,
            approvalActor,
            {
              batchId: approvalBatch?.batchId,
              batchOrder: item.rowIndex,
              batchStt: item.stt,
            },
          );
          if (this.isApprovalResult(updateResult)) {
            queued += 1;
          } else {
            imported += 1;
          }
          updated += 1;
          existingMap.set(termKey, {
            id: targetId,
            definition: definitionVi,
          });
          this.markImportResult(resultItem, 'warning', 'Đã cập nhật');
          continue;
        }

        if (existing) {
          this.markImportResult(
            resultItem,
            'error',
            'Thuật ngữ đã tồn tại trong hệ thống.',
          );
          continue;
        }

        const createdDoc = await this.create(payload, approvalActor, {
          batchId: approvalBatch?.batchId,
          batchOrder: item.rowIndex,
          batchStt: item.stt,
        });
        if (this.isApprovalResult(createdDoc)) {
          queued += 1;
        } else {
          imported += 1;
        }
        created += 1;
        existingMap.set(termKey, {
          id: this.resolveMutationResultId(createdDoc),
          definition: definitionVi,
        });
        this.markImportResult(resultItem, 'ok', 'Đã lưu');
      } catch (error) {
        this.markImportResult(
          resultItem,
          'error',
          error instanceof Error
            ? error.message
            : 'Không thể xử lý thuật ngữ import.',
        );
      } finally {
        await this.notifyImportConfirmProgress(options, {
          stage: 'confirming',
          processed,
          total: preview.importQueue.length,
          detail: {
            created,
            updated,
            queued,
            imported,
          },
        });
      }
    }

    this.importPreviewStore.remove(normalizedPreviewId);
    if (approvalBatch) {
      await this.approvalBatchService.setImportBatchSummary(
        approvalBatch.batchId,
        {
          total: results.length,
          createCount: created,
          updateCount: updated,
          warningCount: results.filter((item) => item.status === 'warning')
            .length,
          errorCount: results.filter((item) => item.status === 'error').length,
          skippedCount: results.filter((item) => item.status === 'skip').length,
        },
      );
    }

    return {
      summary: {
        total: results.length,
        imported,
        queued,
        created,
        updated,
        valid: results.filter((item) => item.status === 'ok').length,
        savable: results.filter(
          (item) => item.status === 'ok' || item.status === 'warning',
        ).length,
        warnings: results.filter((item) => item.status === 'warning').length,
        skipped: results.filter((item) => item.status === 'skip').length,
        errors: results.filter((item) => item.status === 'error').length,
      },
      results,
    };
  }

  /**
   * Chạy confirm import trong nền, giữ request HTTP ngắn và lưu kết quả cho polling.
   */
  private async runImportConfirmJob(
    jobId: string,
    previewId: string,
    approvalActor?: ApprovalActor,
  ): Promise<void> {
    try {
      this.jobStore.markRunning(jobId);
      const result = await this.confirmImportFromSpreadsheet(
        previewId,
        approvalActor,
        {
          onProgress: (progress) =>
            this.jobStore.updateProgress(jobId, progress),
        },
      );

      this.jobStore.markCompleted(jobId, {
        message: 'Xác nhận import từ điển thành công.',
        data: result,
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Không thể xác nhận import từ điển.';
      this.jobStore.markFailed(jobId, { message });
    } finally {
      // Gỡ khóa preview để người dùng có thể quét lại hoặc tạo job mới nếu job đã kết thúc.
      this.importConfirmJobsByPreviewId.delete(previewId);
    }
  }

  /**
   * Lấy job đang hoạt động theo previewId để tránh tạo nhiều job confirm cùng một phiên quét.
   */
  private getActiveImportConfirmJob(previewId: string) {
    const jobId = this.importConfirmJobsByPreviewId.get(previewId);
    if (!jobId) return null;

    try {
      const job = this.jobStore.getJobForAction({
        jobId,
        module: DICTIONARY_BULK_JOB_MODULE,
        action: DICTIONARY_IMPORT_CONFIRM_ACTION,
      });
      if (
        job.status === BulkActionJobStatus.QUEUED ||
        job.status === BulkActionJobStatus.RUNNING
      ) {
        return job;
      }
    } catch {
      // Job hết hạn hoặc sai loại sẽ được bỏ khỏi map để preview không bị khóa vĩnh viễn.
    }

    this.importConfirmJobsByPreviewId.delete(previewId);
    return null;
  }

  /**
   * Đẩy tiến độ confirm import ra job store khi chạy nền; chế độ sync bỏ qua callback này.
   */
  private async notifyImportConfirmProgress(
    options: DictionaryImportConfirmOptions,
    progress: Partial<BulkActionProgress>,
  ): Promise<void> {
    if (!options.onProgress) return;
    await options.onProgress(progress);
  }

  /**
   * Lấy ngưỡng tự chạy async từ config, giá trị <= 0 sẽ tắt cơ chế tự chuyển nền.
   */
  private getImportConfirmAsyncThreshold(): number {
    const threshold = this.configService.get<number>(
      'dictionary.importConfirmAsyncThreshold',
    );
    return Number.isFinite(threshold) ? Number(threshold) : 200;
  }

  /**
   * Xử lý job nền: cập nhật trạng thái dictionary rồi quét lại annotation.
   */
  private async runBulkAutoAnnotateJob(
    jobId: string,
    dictionaryIds: string[],
    enabled: boolean,
  ): Promise<void> {
    try {
      this.jobStore.markRunning(jobId);
      const dictionaries =
        await this.dictionaryRepository.findByIds(dictionaryIds);
      if (dictionaries.length === 0) {
        throw new BadRequestException('Không tìm thấy từ điển cần cập nhật.');
      }

      // Luôn ép đồng bộ (force sync) cho tất cả các ID được frontend gửi lên
      // để xử lý triệt để trường hợp DB và Frontend bị lệch state do crash trước đó.
      const changedDictionaries = dictionaries;

      if (changedDictionaries.length === 0) {
        const emptySyncSummary = this.createEmptyAnnotationSyncSummary();
        this.jobStore.markCompleted(jobId, {
          message: enabled
            ? 'Không có từ điển nào cần bật tự động chú thích.'
            : 'Không có từ điển nào cần tắt tự động chú thích.',
          data: {
            enabled,
            totalTargets: dictionaryIds.length,
            resolvedTargets: dictionaries.length,
            changedCount: 0,
            skippedCount: dictionaryIds.length,
            autoAnnotationSync: emptySyncSummary,
          },
        });
        return;
      }

      const changedDictionaryIds = changedDictionaries.map((item) =>
        sanitizeId(item._id),
      );

      await this.dictionaryRepository.updateAutoAnnotateByIds(
        changedDictionaryIds,
        enabled,
      );

      const syncResult = await this.dictionaryAnnotationService.syncBulk({
        dictionaries: changedDictionaries.map((item) => ({
          dictionaryId: sanitizeId(item._id),
          translations: this.objectFromMap(item.translations),
          enabled,
        })),
        onProgress: (progress) => this.jobStore.updateProgress(jobId, progress),
      });

      this.jobStore.markCompleted(jobId, {
        message: enabled
          ? 'Đã bật tự động chú thích hàng loạt thành công.'
          : 'Đã tắt tự động chú thích hàng loạt thành công.',
        data: {
          enabled,
          totalTargets: dictionaryIds.length,
          resolvedTargets: dictionaries.length,
          changedCount: changedDictionaryIds.length,
          skippedCount: dictionaryIds.length - changedDictionaryIds.length,
          updatedDictionaries: changedDictionaryIds.length,
          autoAnnotationSync: syncResult,
        },
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Không thể cập nhật auto annotate.';
      this.jobStore.markFailed(jobId, { message });
    }
  }

  /**
   * Tạo summary rỗng để response polling luôn giữ cấu trúc ổn định.
   */
  private createEmptyAnnotationSyncSummary(): AnnotationSyncSummary {
    return {
      dictionaryCount: 0,
      scannedQuestions: 0,
      scannedEssays: 0,
      updatedQuestions: 0,
      updatedEssays: 0,
      addedAnnotations: 0,
      removedAnnotations: 0,
    };
  }

  /**
   * Khóa so trùng không phân biệt hoa/thường, thống nhất giữa scan và confirm.
   */
  private buildDuplicateKey(value: unknown): string {
    return normalizeQuestionContent(value).toLowerCase();
  }

  /**
   * Cập nhật trạng thái một dòng import trong response confirm.
   */
  private markImportResult(
    resultItem: DictionaryImportRowResult | undefined,
    status: DictionaryImportRowResult['status'],
    message: string,
  ): void {
    if (!resultItem) return;
    resultItem.status = status;
    resultItem.message = message;
  }

  /**
   * Chuẩn hóa payload tạo mới trước khi lưu DB.
   * Xử lý cấu trúc translations đa ngôn ngữ.
   */
  private normalizeCreatePayload(dto: CreateDictionaryRequestDto): any {
    const translations: Record<string, any> = {};
    let hasTranslations = false;

    if (dto.translations) {
      for (const lang of Object.keys(dto.translations)) {
        const trans = (dto.translations as any)[lang];
        if (!trans) continue;

        const term = normalizeQuestionContent(trans.term);
        const definition = normalizeMultilineContent(trans.definition);

        // Bỏ qua nếu cả term và definition đều rỗng
        if (!term && !definition) continue;

        if (!term)
          throw new BadRequestException(
            `Thuật ngữ (${lang}) không được để trống.`,
          );
        if (!definition)
          throw new BadRequestException(
            `Định nghĩa (${lang}) không được để trống.`,
          );

        translations[lang] = { term, definition };
        hasTranslations = true;
      }
    }

    if (!hasTranslations) {
      throw new BadRequestException(
        'Thuật ngữ cần có ít nhất một bản dịch hợp lệ.',
      );
    }

    return {
      translations,
      autoAnnotateEnabled: Boolean(dto.autoAnnotateEnabled),
    };
  }

  /**
   * Chuẩn hóa payload update và chỉ giữ các trường thật sự được gửi lên.
   */
  private normalizeUpdatePayload(
    dto: UpdateDictionaryRequestDto,
  ): Partial<Dictionary> {
    const payload: Partial<Dictionary> = {};

    if (dto.translations) {
      const translations: Record<string, any> = {};
      for (const lang of Object.keys(dto.translations)) {
        const trans = (dto.translations as any)[lang];
        if (!trans) continue;

        const term = normalizeQuestionContent(trans.term);
        const definition = normalizeMultilineContent(trans.definition);

        if (!term && !definition) continue;
        if (!term)
          throw new BadRequestException(
            `Thuật ngữ (${lang}) không được để trống.`,
          );
        if (!definition)
          throw new BadRequestException(
            `Định nghĩa (${lang}) không được để trống.`,
          );

        translations[lang] = { term, definition };
      }
      payload.translations = translations as any;
    }

    if (Object.prototype.hasOwnProperty.call(dto, 'autoAnnotateEnabled')) {
      payload.autoAnnotateEnabled = Boolean(dto.autoAnnotateEnabled);
    }

    if (Object.keys(payload).length === 0) {
      return {};
    }

    return payload;
  }

  /**
   * Đảm bảo thuật ngữ không trùng sau khi chuẩn hóa khoảng trắng và hoa/thường.
   */
  private async ensureUniqueTerm(
    term: string,
    excludeId?: string,
  ): Promise<void> {
    const exists = await this.dictionaryRepository.existsByTerm(
      term,
      excludeId,
    );
    if (exists) {
      throw new ConflictException(
        `Thuật ngữ "${term}" đã tồn tại trong từ điển.`,
      );
    }
  }

  /**
   * Lấy document từ điển hiện có và chuẩn hóa lỗi id.
   */
  private async getExistingDictionary(id: string): Promise<DictionaryDocument> {
    this.ensureValidObjectId(id);
    const dictionary = await this.dictionaryRepository.findById(id);
    if (!dictionary) {
      throw new NotFoundException('Không tìm thấy từ điển.');
    }
    return dictionary;
  }

  /**
   * Kiểm tra ObjectId trước khi query để tránh lỗi cast của MongoDB.
   */
  private ensureValidObjectId(id: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID từ điển không hợp lệ.');
    }
  }

  /**
   * Chuẩn hóa danh sách id theo dạng unique và hợp lệ.
   */
  private normalizeDictionaryIds(dictionaryIds: string[]): string[] {
    const normalizedIds = Array.from(
      new Set(
        (Array.isArray(dictionaryIds) ? dictionaryIds : []).map(sanitizeId),
      ),
    ).filter(Boolean);
    if (normalizedIds.length === 0) {
      throw new BadRequestException('Danh sách từ điển không được để trống.');
    }
    const invalidId = normalizedIds.find((id) => !Types.ObjectId.isValid(id));
    if (invalidId) {
      throw new BadRequestException(`ID từ điển không hợp lệ: ${invalidId}.`);
    }
    return normalizedIds;
  }

  /**
   * Kiểm tra cấu hình approval để quyết định ghi trực tiếp hay chuyển sang luồng chờ duyệt.
   */
  private shouldQueueApproval(): boolean {
    return this.approvalToggle.isEnabledFor(ChangeModule.DICTIONARY);
  }

  /**
   * Tạo request approval theo cấu trúc chung, giữ payload đã chuẩn hóa để handler stage lại nhất quán.
   */
  private async createApprovalRequest(input: {
    operation: ChangeOperation;
    targetId?: string;
    payload: Record<string, unknown>;
    approvalActor?: ApprovalActor;
    batchOptions?: DictionaryApprovalBatchOptions;
  }) {
    const requester = this.requireApprovalActor(input.approvalActor);
    const request = await this.approvalRequestService.createRequest({
      module: ChangeModule.DICTIONARY,
      operation: input.operation,
      targetId: input.targetId,
      batchId: input.batchOptions?.batchId,
      batchType: input.batchOptions?.batchId
        ? ChangeBatchType.IMPORT_DICTIONARY
        : undefined,
      batchOrder: input.batchOptions?.batchOrder,
      batchStt: input.batchOptions?.batchStt,
      payload: input.payload,
      requester,
    });

    return {
      mode: 'approval',
      requestId: request.requestId,
      status: request.status,
      targetId: request.targetId,
      targetLabel: request.targetLabel,
      summary: request.summary,
      staging: request.staging,
      preview: request.preview,
    } as const;
  }

  /**
   * Tạo metadata batch cho import dictionary để màn hình approval quản lý theo lô.
   */
  private async createDictionaryImportBatch(
    preview: DictionaryImportPreview,
    approvalActor?: ApprovalActor,
  ) {
    const createdBy = this.requireApprovalActor(approvalActor);

    return this.approvalBatchService.createDictionaryImportBatch({
      fileName: preview.sourceFileName,
      sheetName: preview.selectedSheet,
      createdBy,
      summary: {
        total: preview.summary.total,
        createCount: preview.summary.createReady,
        updateCount: preview.summary.updateReady,
        warningCount: preview.summary.warnings,
        errorCount: preview.summary.errors,
        skippedCount: preview.summary.skipped,
      },
    });
  }

  /**
   * Approval cần actor để ghi audit trail rõ ràng và tránh request không xác định người tạo.
   */
  private requireApprovalActor(approvalActor?: ApprovalActor): ApprovalActor {
    if (!approvalActor?.id || !approvalActor.username) {
      throw new BadRequestException('Thiếu thông tin người tạo yêu cầu duyệt.');
    }

    return approvalActor;
  }

  /**
   * Nhận diện kết quả đã đưa vào hàng chờ approval để thống kê import chính xác.
   */
  private isApprovalResult(value: unknown): value is {
    mode: 'approval';
    staging?: { testTargetId?: string };
  } {
    const result = value as { mode?: string } | null;
    return Boolean(
      result && typeof result === 'object' && result.mode === 'approval',
    );
  }

  /**
   * Lấy id từ kết quả mutation cho cả ghi trực tiếp và queued approval.
   */
  private resolveMutationResultId(value: unknown): string {
    if (!value || typeof value !== 'object') return '';

    const result = value as {
      id?: string;
      staging?: { testTargetId?: string };
    };
    return sanitizeId(result.id || result.staging?.testTargetId);
  }

  /**
   * Chuyển đổi Map sang plain object cho response.
   */
  private objectFromMap(map: any) {
    if (!map) return {};
    if (typeof map.entries === 'function') {
      return Object.fromEntries(map.entries());
    }
    if (typeof map === 'object') {
      return Object.fromEntries(Object.entries(map));
    }
    return map || {};
  }

  /**
   * Chuẩn hóa document MongoDB thành response ổn định cho frontend.
   * Cập nhật trả về translations.
   */
  private mapToResponse(
    dictionary: DictionaryDocument,
    language?: string,
  ): DictionaryResponse {
    let translations = this.objectFromMap(dictionary.translations);

    // Filter theo language nếu có
    if (language && translations && translations[language]) {
      translations = {
        [language]: translations[language],
      };
    }

    return {
      id: sanitizeId(dictionary._id),
      translations,
      autoAnnotateEnabled: Boolean(dictionary.autoAnnotateEnabled),
      createdAt: dictionary.createdAt ?? null,
      updatedAt: dictionary.updatedAt ?? null,
    };
  }
}

export interface DictionaryResponse {
  id: string;
  translations: Record<string, { term: string; definition: string }>;
  autoAnnotateEnabled: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}
