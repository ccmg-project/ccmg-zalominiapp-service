import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import * as xlsx from 'xlsx';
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
import {
  AnnotationSyncSummary,
  DictionaryAnnotationService,
} from './dictionary-annotation.service';
import { BulkActionJobStoreService } from '../../../common/jobs/bulk-action-job-store.service';
import {
  DICTIONARY_BULK_AUTO_ANNOTATE_ACTION,
  DICTIONARY_BULK_JOB_MODULE,
} from '../constants/dictionary-approval-actions.constant';
import {
  ChangeBatchType,
  ChangeModule,
  ChangeOperation,
} from '../../approval/constants/approval.constants';
import { ApprovalBatchService } from '../../approval/core/approval-batch.service';
import { ApprovalActor } from '../../approval/contracts/approval-handler.interface';
import { ApprovalModuleToggleService } from '../../approval/core/approval-module-toggle.service';
import { ApprovalRequestService } from '../../approval/core/approval-request.service';
import {
  DictionaryImportPreviewStoreService,
  DictionaryImportPreview,
  DictionaryImportQueueItem,
  DictionaryImportRowResult,
} from './dictionary-import-preview-store.service';

const IMPORT_TEMPLATE_FILE_NAME = 'import_dictionary_template.xlsx';
const IMPORT_TEMPLATE_SHEET_NAME = 'Mau_Import_Tu_Dien';
const DICTIONARY_SPREADSHEET_HEADERS = ['Thuật ngữ', 'Nội dung thuật ngữ'];

interface DictionaryApprovalBatchOptions {
  batchId?: string;
  batchOrder?: number;
  batchStt?: string;
}

@Injectable()
export class DictionaryService {
  constructor(
    private readonly dictionaryRepository: DictionaryRepository,
    private readonly dictionaryAnnotationService: DictionaryAnnotationService,
    private readonly importPreviewStore: DictionaryImportPreviewStoreService,
    private readonly jobStore: BulkActionJobStoreService,
    private readonly approvalToggle: ApprovalModuleToggleService,
    private readonly approvalRequestService: ApprovalRequestService,
    private readonly approvalBatchService: ApprovalBatchService,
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
    await this.ensureUniqueTerm(payload.term);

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
          term: created.term,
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

    if (payload.term && payload.term !== existing.term) {
      await this.ensureUniqueTerm(payload.term, id);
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

    const termChanged =
      payload.term !== undefined && payload.term !== existing.term;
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
          term: updated.term,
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

    if (this.shouldQueueApproval()) {
      return this.createApprovalRequest({
        operation: ChangeOperation.UPDATE,
        targetId: dictionaryIds[0],
        payload: {
          action: DICTIONARY_BULK_AUTO_ANNOTATE_ACTION,
          dictionaryIds,
          enabled,
          totalTargets: dictionaryIds.length,
        },
        approvalActor,
      });
    }

    const job = this.jobStore.createJob({
      module: DICTIONARY_BULK_JOB_MODULE,
      action: DICTIONARY_BULK_AUTO_ANNOTATE_ACTION,
      metadata: {
        dictionaryIds,
        enabled,
      },
    });

    void this.runBulkAutoAnnotateJob(
      job.jobId,
      dictionaryIds,
      enabled,
    );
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
    const workbook = xlsx.utils.book_new();
    const rows = [
      DICTIONARY_SPREADSHEET_HEADERS,
      [
        'khoản 1 Điều 54 Luật Kinh doanh bất động sản 2023',
        'Nội dung định nghĩa mẫu...',
      ],
    ];
    const worksheet = xlsx.utils.aoa_to_sheet(rows);
    xlsx.utils.book_append_sheet(
      workbook,
      worksheet,
      IMPORT_TEMPLATE_SHEET_NAME,
    );

    const buffer = xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    return { fileName: IMPORT_TEMPLATE_FILE_NAME, buffer };
  }

  /**
   * Quét file import, trả preview để người dùng kiểm tra trước khi ghi DB.
   */
  async previewImportFromSpreadsheet(input: {
    fileBuffer: Buffer;
    sheetName?: string;
    sourceFileName?: string;
  }) {
    const scanned = await this.scanDictionariesFromSpreadsheet(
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
   * Xác nhận import trực tiếp vào DB sau khi preview hợp lệ.
   */
  async confirmImportFromSpreadsheet(
    previewId: string,
    approvalActor?: ApprovalActor,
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
    const existingMap = await this.buildExistingDictionaryMapByTerm();
    const seenTerms = new Set<string>();
    let imported = 0;
    let created = 0;
    let updated = 0;
    let queued = 0;

    for (const item of preview.importQueue) {
      const resultItem = resultByRowIndex.get(item.rowIndex);
      const action = item.action === 'update' ? 'update' : 'create';
      const payload = {
        term: normalizeQuestionContent(item.payload.term),
        definition: normalizeMultilineContent(item.payload.definition),
      };
      const termKey = this.buildDuplicateKey(payload.term);

      if (!payload.term || !payload.definition) {
        this.markImportResult(
          resultItem,
          'error',
          'Dữ liệu thuật ngữ không hợp lệ khi xác nhận import.',
        );
        continue;
      }
      if (seenTerms.has(termKey)) {
        this.markImportResult(
          resultItem,
          'error',
          'Thuật ngữ bị trùng trong phiên xác nhận import.',
        );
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
          if (existing && existing.definition === payload.definition) {
            this.markImportResult(
              resultItem,
              'skip',
              'Nội dung không đổi, bỏ qua cập nhật.',
            );
            continue;
          }

          const updateResult = await this.update(targetId, payload, approvalActor, {
            batchId: approvalBatch?.batchId,
            batchOrder: item.rowIndex,
            batchStt: item.stt,
          });
          if (this.isApprovalResult(updateResult)) {
            queued += 1;
          } else {
            imported += 1;
          }
          updated += 1;
          existingMap.set(termKey, {
            id: targetId,
            definition: payload.definition,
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
          definition: payload.definition,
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

      const changedDictionaries = dictionaries.filter(
        (item) => Boolean(item.autoAnnotateEnabled) !== enabled,
      );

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
          term: item.term,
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
   * Đọc workbook và chuyển dữ liệu thành preview import có phân loại create/update/skip/error.
   */
  private async scanDictionariesFromSpreadsheet(
    fileBuffer: Buffer,
    sheetName = '',
  ) {
    if (!fileBuffer || !Buffer.isBuffer(fileBuffer)) {
      throw new BadRequestException('Không tìm thấy dữ liệu file cần import.');
    }

    const workbook = xlsx.read(fileBuffer, {
      type: 'buffer',
      cellStyles: true,
    });
    const sheetNames = workbook.SheetNames || [];
    if (sheetNames.length === 0) {
      throw new BadRequestException('File import không có dữ liệu hợp lệ.');
    }

    const requestedSheetName = sanitizeId(sheetName);
    const candidateSheets = requestedSheetName
      ? [requestedSheetName]
      : sheetNames;
    if (requestedSheetName && !sheetNames.includes(requestedSheetName)) {
      throw new BadRequestException(
        'Sheet đã chọn không tồn tại trong file import.',
      );
    }

    const selected = this.selectDictionaryWorksheet(workbook, candidateSheets);
    const columnIndex = this.detectDictionaryColumns(
      selected.rows,
      selected.headerIndex,
    );
    const existingMap = await this.buildExistingDictionaryMapByTerm();
    const seenTerms = new Set<string>();
    const results: DictionaryImportRowResult[] = [];
    const importQueue: DictionaryImportQueueItem[] = [];

    for (
      let index = selected.headerIndex + 1;
      index < selected.rows.length;
      index += 1
    ) {
      const rowEntry = selected.rows[index];
      if (!rowEntry || rowEntry.isHidden) continue;

      const row = rowEntry.cells;
      const rowIndex = Number.isInteger(rowEntry.excelRowNumber)
        ? rowEntry.excelRowNumber
        : index + 1;
      const rawStt = columnIndex.stt !== undefined ? row[columnIndex.stt] : '';
      const stt = this.getCellText(rawStt) || `Dòng ${rowIndex}`;
      if (row.every((cell) => !this.getCellText(cell))) continue;

      const term = normalizeQuestionContent(row[columnIndex.term]);
      const definition = normalizeMultilineContent(row[columnIndex.definition]);
      const termKey = this.buildDuplicateKey(term);

      if (!term) {
        results.push({
          rowIndex,
          stt,
          status: 'error',
          message: 'Thiếu dữ liệu ở cột "Thuật ngữ".',
        });
        continue;
      }
      if (!definition) {
        results.push({
          rowIndex,
          stt,
          status: 'error',
          message: 'Thiếu dữ liệu ở cột "Nội dung thuật ngữ".',
        });
        continue;
      }
      if (seenTerms.has(termKey)) {
        results.push({
          rowIndex,
          stt,
          status: 'error',
          message: 'Thuật ngữ bị trùng trong cùng file import.',
        });
        continue;
      }
      seenTerms.add(termKey);

      const existing = existingMap.get(termKey);
      if (existing) {
        if (!sanitizeId(existing.id)) {
          results.push({
            rowIndex,
            stt,
            status: 'error',
            message: 'Không xác định được ID thuật ngữ hiện có để cập nhật.',
          });
          continue;
        }
        if (existing.definition === definition) {
          results.push({
            rowIndex,
            stt,
            status: 'skip',
            message: 'Thuật ngữ đã tồn tại và nội dung không đổi, bỏ qua.',
          });
          continue;
        }

        importQueue.push({
          rowIndex,
          stt,
          action: 'update',
          targetId: existing.id,
          payload: { term, definition },
        });
        results.push({
          rowIndex,
          stt,
          status: 'warning',
          message: 'Thuật ngữ đã tồn tại, sẽ cập nhật nội dung khi xác nhận.',
        });
        continue;
      }

      importQueue.push({
        rowIndex,
        stt,
        action: 'create',
        targetId: '',
        payload: { term, definition },
      });
      results.push({ rowIndex, stt, status: 'ok', message: 'OK' });
    }

    return {
      selectedSheet: selected.selectedSheetName,
      availableSheets: sheetNames,
      results,
      importQueue,
      summary: {
        total: results.length,
        valid: results.filter((item) => item.status === 'ok').length,
        savable: importQueue.length,
        createReady: importQueue.filter((item) => item.action === 'create')
          .length,
        updateReady: importQueue.filter((item) => item.action === 'update')
          .length,
        warnings: results.filter((item) => item.status === 'warning').length,
        skipped: results.filter((item) => item.status === 'skip').length,
        errors: results.filter((item) => item.status === 'error').length,
      },
    };
  }

  /**
   * Chọn sheet có dòng header phù hợp nhất trong workbook import.
   */
  private selectDictionaryWorksheet(
    workbook: xlsx.WorkBook,
    candidateSheets: string[],
  ) {
    let rows: SpreadsheetRowEntry[] = [];
    let headerIndex = 0;
    let bestScore = -1;
    let selectedSheetName = candidateSheets[0];

    for (const sheet of candidateSheets) {
      const worksheet = workbook.Sheets[sheet];
      if (!worksheet) continue;

      const sheetRows = this.buildSheetEntries(worksheet);
      if (sheetRows.length === 0) continue;

      const detected = this.detectHeaderIndex(sheetRows);
      if (detected.score > bestScore) {
        bestScore = detected.score;
        headerIndex = detected.index;
        rows = sheetRows;
        selectedSheetName = sheet;
      }
    }

    if (rows.length === 0 || bestScore < 1) {
      throw new BadRequestException(
        'Không tìm thấy dòng tiêu đề phù hợp trong file import.',
      );
    }

    return { rows, headerIndex, selectedSheetName };
  }

  /**
   * Chuyển worksheet thành danh sách dòng, giữ số dòng Excel và trạng thái ẩn.
   */
  private buildSheetEntries(worksheet: xlsx.WorkSheet): SpreadsheetRowEntry[] {
    if (!worksheet?.['!ref']) return [];

    const range = xlsx.utils.decode_range(worksheet['!ref']);
    const hiddenRows = Array.isArray(worksheet['!rows'])
      ? worksheet['!rows']
      : [];
    const rawRows = xlsx.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      defval: '',
    });
    const rows = this.ensureColumnsFromDelimitedSheet(
      Array.isArray(rawRows) ? rawRows : [],
    );

    return rows.map((cells, rowOffset) => {
      const absoluteRowIndex = range.s.r + rowOffset;
      return {
        cells: Array.isArray(cells) ? cells : [],
        excelRowNumber: absoluteRowIndex + 1,
        isHidden: Boolean(hiddenRows[absoluteRowIndex]?.hidden),
      };
    });
  }

  /**
   * Tách các file CSV/TSV bị đọc thành một cột duy nhất thành nhiều cột đúng nghĩa.
   */
  private ensureColumnsFromDelimitedSheet(rowSet: unknown[][]): unknown[][] {
    const firstRow = rowSet[0] || [];
    if (firstRow.length !== 1 || typeof firstRow[0] !== 'string') return rowSet;

    const headerText = firstRow[0];
    const delimiter = headerText.includes(';')
      ? ';'
      : headerText.includes('\t')
        ? '\t'
        : null;
    if (!delimiter) return rowSet;

    const expectedLength = headerText.split(delimiter).length;
    return rowSet.map((row) => {
      if (!row || row.length === 0) return [];
      if (row.length > 1) return row;

      const raw = row[0] == null ? '' : String(row[0]);
      const parts = raw.split(delimiter);
      if (parts.length < expectedLength) {
        return [...parts, ...Array(expectedLength - parts.length).fill('')];
      }
      return parts;
    });
  }

  /**
   * Tìm dòng header bằng cách chấm điểm các cột term/definition.
   */
  private detectHeaderIndex(rowSet: SpreadsheetRowEntry[], scanLimit = 200) {
    let bestIndex = 0;
    let bestScore = -1;

    for (
      let index = 0;
      index < Math.min(rowSet.length, scanLimit);
      index += 1
    ) {
      const entry = rowSet[index];
      if (!entry || entry.isHidden) continue;

      let score = 0;
      entry.cells.forEach((cell) => {
        const key = this.normalizeHeader(cell);
        if (this.doesHeaderMatchField(key, 'term')) score += 1;
        if (this.doesHeaderMatchField(key, 'definition')) score += 1;
      });

      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
      if (score >= 2) break;
    }

    return { index: bestIndex, score: bestScore };
  }

  /**
   * Xác định vị trí cột STT, thuật ngữ và định nghĩa từ vùng header đã phát hiện.
   */
  private detectDictionaryColumns(
    rows: SpreadsheetRowEntry[],
    headerIndex: number,
  ): { stt?: number; term: number; definition: number } {
    const columnIndex: { stt?: number; term?: number; definition?: number } =
      {};
    const applyHeaderScan = (row: unknown[]) => {
      row.forEach((header, index) => {
        const key = this.normalizeHeader(header);
        if (!key) return;
        if (
          columnIndex.stt === undefined &&
          this.doesHeaderMatchField(key, 'stt')
        ) {
          columnIndex.stt = index;
        }
        if (
          columnIndex.term === undefined &&
          this.doesHeaderMatchField(key, 'term')
        ) {
          columnIndex.term = index;
        }
        if (
          columnIndex.definition === undefined &&
          this.doesHeaderMatchField(key, 'definition')
        ) {
          columnIndex.definition = index;
        }
      });
    };

    applyHeaderScan(rows[headerIndex]?.cells || []);
    rows.slice(0, Math.min(rows.length, 20)).forEach((entry) => {
      applyHeaderScan(entry?.cells || []);
    });

    const missingColumns: string[] = [];
    if (columnIndex.term === undefined) missingColumns.push('Thuật ngữ');
    if (columnIndex.definition === undefined) {
      missingColumns.push('Nội dung thuật ngữ');
    }
    if (missingColumns.length > 0) {
      throw new BadRequestException(
        `File import thiếu cột bắt buộc: ${missingColumns.join(', ')}.`,
      );
    }

    return {
      stt: columnIndex.stt,
      term: columnIndex.term as number,
      definition: columnIndex.definition as number,
    };
  }

  /**
   * Dựng map thuật ngữ hiện có để scan/confirm import so trùng ổn định.
   */
  private async buildExistingDictionaryMapByTerm(): Promise<
    Map<string, { id: string; definition: string }>
  > {
    const docs = await this.dictionaryRepository.findForImportDuplicateMap();
    const result = new Map<string, { id: string; definition: string }>();

    docs.forEach((doc) => {
      const duplicateKey = this.buildDuplicateKey(doc.term);
      if (!duplicateKey || result.has(duplicateKey)) return;
      result.set(duplicateKey, {
        id: sanitizeId(doc._id),
        definition: normalizeMultilineContent(doc.definition),
      });
    });

    return result;
  }

  /**
   * Chuẩn hóa header về ASCII không dấu để nhận các template nhập khác nhau.
   */
  private normalizeHeader(value: unknown): string {
    const rawValue = this.extractHeaderText(value);
    if (!rawValue) return '';

    return String(rawValue)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\uFEFF/g, '')
      .replace(/\u00A0/g, ' ')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, '')
      .trim();
  }

  /**
   * Lấy text header từ cell thường hoặc cell rich text của Excel.
   */
  private extractHeaderText(value: unknown): unknown {
    if (value && typeof value === 'object') {
      const cell = value as {
        text?: string;
        richText?: Array<{ text?: string }>;
      };
      if (typeof cell.text === 'string') return cell.text;
      if (Array.isArray(cell.richText)) {
        return cell.richText.map((item) => item.text || '').join('');
      }
    }

    return value;
  }

  /**
   * So khớp tên cột theo các alias thường gặp từ file cũ.
   */
  private doesHeaderMatchField(
    headerKey: string,
    field: 'stt' | 'term' | 'definition',
  ): boolean {
    const aliases = {
      stt: ['stt', 'sothutu'],
      term: ['thuatngu', 'term'],
      definition: ['noidungthuatngu', 'dinhnghia', 'definition'],
    };

    return aliases[field].some(
      (alias) => headerKey === alias || headerKey.includes(alias),
    );
  }

  /**
   * Đọc text từ cell và loại bỏ ký tự ẩn hay gặp trong file import.
   */
  private getCellText(value: unknown): string {
    if (value == null) return '';
    return String(value)
      .replace(/\uFEFF/g, '')
      .replace(/\u00A0/g, ' ')
      .replace(/[\u200B-\u200D\u2060]/g, '')
      .trim();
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
   */
  private normalizeCreatePayload(dto: CreateDictionaryRequestDto): Dictionary {
    const term = normalizeQuestionContent(dto.term);
    const definition = normalizeMultilineContent(dto.definition);
    if (!term) throw new BadRequestException('Thuật ngữ không được để trống.');
    if (!definition)
      throw new BadRequestException('Định nghĩa không được để trống.');

    return {
      term,
      definition,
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
    if (Object.prototype.hasOwnProperty.call(dto, 'term')) {
      const term = normalizeQuestionContent(dto.term);
      if (!term)
        throw new BadRequestException('Thuật ngữ không được để trống.');
      payload.term = term;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'definition')) {
      const definition = normalizeMultilineContent(dto.definition);
      if (!definition)
        throw new BadRequestException('Định nghĩa không được để trống.');
      payload.definition = definition;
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
      throw new ConflictException('Thuật ngữ đã tồn tại trong từ điển.');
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
   * Chuẩn hóa document MongoDB thành response ổn định cho frontend.
   */
  private mapToResponse(dictionary: DictionaryDocument): DictionaryResponse {
    return {
      id: sanitizeId(dictionary._id),
      term: dictionary.term,
      definition: dictionary.definition,
      autoAnnotateEnabled: Boolean(dictionary.autoAnnotateEnabled),
      createdAt: dictionary.createdAt ?? null,
      updatedAt: dictionary.updatedAt ?? null,
    };
  }
}

export interface DictionaryResponse {
  id: string;
  term: string;
  definition: string;
  autoAnnotateEnabled: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

interface SpreadsheetRowEntry {
  cells: unknown[];
  excelRowNumber: number;
  isHidden: boolean;
}
