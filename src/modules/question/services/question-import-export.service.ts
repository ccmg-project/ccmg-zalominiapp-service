import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BulkActionJobStoreService } from '../../../common/jobs/bulk-action-job-store.service';
import { decodeTextWithAnnotationMarkup } from '../../../common/utils/annotation-markup.util';
import { sanitizeId } from '../../../common/utils/text-sanitizer.util';
import { DictionaryAnnotationService } from '../../dictionaries/services/dictionary-annotation.service';
import { ExamCategory } from '../../exams/schemas/exam.schema';
import { ApprovalBatchService } from '../../approval/core/approval-batch.service';
import { ApprovalModuleToggleService } from '../../approval/core/approval-module-toggle.service';
import { ApprovalRequestService } from '../../approval/core/approval-request.service';
import {
  ChangeBatchType,
  ChangeModule,
  ChangeOperation,
} from '../../approval/constants/approval.constants';
import { ApprovalActor } from '../../approval/contracts/approval-handler.interface';
import { QuestionStatus } from '../schemas/question.schema';
import { QuestionRepository } from '../repositories/question.repository';
import {
  QuestionAdminService,
  QuestionEditorInfo,
} from './question-admin.service';
import { QuestionImportPreviewStoreService } from './question-import-preview-store.service';
import { QuestionPayloadNormalizerService } from './question-payload-normalizer.service';
import { QuestionSpreadsheetService } from './question-spreadsheet.service';

export const QUESTION_IMPORT_JOB_MODULE = 'question_import';
export const QUESTION_IMPORT_CONFIRM_ACTION = 'confirm_import';

interface ExistingQuestionIndex {
  byExactKey: Map<string, ExistingQuestionEntry>;
  byContentKey: Map<string, ExistingQuestionEntry[]>;
}

interface ExistingQuestionEntry {
  id: string;
  data: Record<string, any>;
  exactKey: string;
  contentKey: string;
}

@Injectable()
export class QuestionImportExportService {
  constructor(
    private readonly questionRepository: QuestionRepository,
    private readonly questionAdminService: QuestionAdminService,
    private readonly questionPayloadNormalizer: QuestionPayloadNormalizerService,
    private readonly questionSpreadsheetService: QuestionSpreadsheetService,
    private readonly questionImportPreviewStore: QuestionImportPreviewStoreService,
    private readonly bulkActionJobStore: BulkActionJobStoreService,
    private readonly dictionaryAnnotationService: DictionaryAnnotationService,
    private readonly approvalToggle: ApprovalModuleToggleService,
    private readonly approvalRequestService: ApprovalRequestService,
    private readonly approvalBatchService: ApprovalBatchService,
  ) {}

  /**
   * Tạo file mẫu import dùng chung cho màn quản trị câu hỏi.
   */
  generateImportTemplate() {
    return this.questionSpreadsheetService.buildImportTemplate();
  }

  /**
   * Export toàn bộ câu hỏi theo format import để admin có thể chỉnh và import lại.
   */
  async generateExportWorkbook() {
    const questions = await this.questionRepository.findAllForExport();
    return this.questionSpreadsheetService.buildExportWorkbook(
      questions.map((question) => question.toObject()),
    );
  }

  /**
   * Quét file Excel/CSV và lưu preview tạm, chưa ghi DB ở bước này.
   */
  async previewImport(input: {
    category: string;
    fileBuffer: Buffer;
    sheetName?: string;
    sourceFileName?: string;
    editorInfo?: QuestionEditorInfo | null;
  }) {
    const category = this.questionPayloadNormalizer.normalizeCategory(
      input.category,
    );
    if (!input.fileBuffer?.length) {
      throw new BadRequestException('Vui lòng chọn file để import.');
    }

    const parsed = this.questionSpreadsheetService.parseImportWorkbook(
      input.fileBuffer,
      input.sheetName,
    );
    const existingQuestions =
      await this.questionRepository.findDuplicateCandidatesByCategory(category);
    const existingIndex = this.buildExistingQuestionIndex(existingQuestions);
    const seenInFile = new Set<string>();

    const results: any[] = [];
    const importQueue: any[] = [];
    for (const row of parsed.rows) {
      const rowResult = await this.buildPreviewRow({
        row,
        category,
        existingIndex,
        seenInFile,
        editorInfo: input.editorInfo,
      });
      results.push(rowResult);
      if (rowResult.queueItem) importQueue.push(rowResult.queueItem);
    }

    const summary = this.buildPreviewSummary(results);
    const preview = this.questionImportPreviewStore.save({
      category,
      sourceFileName: sanitizeId(input.sourceFileName),
      selectedSheet: parsed.selectedSheet,
      results: results.map(({ queueItem: _queueItem, ...result }) => result),
      importQueue,
      summary,
    });

    return {
      previewId: preview.previewId,
      expiresAt: preview.expiresAt,
      category,
      selectedSheet: parsed.selectedSheet,
      sourceFileName: preview.sourceFileName,
      summary,
      results: preview.results,
    };
  }

  /**
   * Xác nhận import, hỗ trợ chạy nền để tránh timeout với file lớn.
   */
  async confirmImport(input: {
    category: string;
    previewId: string;
    async?: boolean;
    editorInfo?: QuestionEditorInfo | null;
    approvalActor?: ApprovalActor;
  }) {
    const category = this.questionPayloadNormalizer.normalizeCategory(
      input.category,
    );
    const preview = this.questionImportPreviewStore.getOrThrow(
      category,
      input.previewId,
    );

    if (input.async) {
      const job = this.bulkActionJobStore.createJob({
        module: QUESTION_IMPORT_JOB_MODULE,
        action: QUESTION_IMPORT_CONFIRM_ACTION,
        metadata: {
          category,
          previewId: input.previewId,
          totalTargets: preview.importQueue.length,
        },
      });

      setImmediate(async () => {
        this.bulkActionJobStore.markRunning(job.jobId);
        try {
          const result = await this.executeConfirmImport(
            category,
            preview,
            input.editorInfo,
            input.approvalActor,
            job.jobId,
          );
          this.questionImportPreviewStore.remove(input.previewId);
          this.bulkActionJobStore.markCompleted(job.jobId, result);
        } catch (error) {
          this.bulkActionJobStore.markFailed(job.jobId, {
            message:
              error instanceof Error
                ? error.message
                : 'Xác nhận import câu hỏi thất bại.',
          });
        }
      });

      return {
        mode: 'async',
        ...this.bulkActionJobStore.toResponse(job),
      };
    }

    const result = await this.executeConfirmImport(
      category,
      preview,
      input.editorInfo,
      input.approvalActor,
    );
    this.questionImportPreviewStore.remove(input.previewId);
    return { mode: 'sync', ...result };
  }

  /**
   * Lấy trạng thái job confirm import, kiểm tra đúng module/action để polling an toàn.
   */
  getConfirmImportJobStatus(jobId: string) {
    const job = this.bulkActionJobStore.getJobForAction({
      jobId,
      module: QUESTION_IMPORT_JOB_MODULE,
      action: QUESTION_IMPORT_CONFIRM_ACTION,
    });
    return this.bulkActionJobStore.toResponse(job);
  }

  private async buildPreviewRow(input: {
    row: any;
    category: ExamCategory;
    existingIndex: ExistingQuestionIndex;
    seenInFile: Set<string>;
    editorInfo?: QuestionEditorInfo | null;
  }) {
    const row = input.row;
    const importFlag = this.parseYesNo(row.importFlag, true);
    const base = {
      rowNumber: row.rowNumber,
      stt: row.stt,
      importFlag: row.importFlag || '',
    };

    if (importFlag === false) {
      return {
        ...base,
        status: 'skipped',
        operation: 'skip',
        message: 'Dòng được bỏ qua vì Import = No.',
      };
    }

    const parsedOptions = this.questionSpreadsheetService.parseOptionsCell(
      row.optionsText,
    );
    if (parsedOptions.error) {
      return this.buildErrorRow(base, parsedOptions.error);
    }

    const correctKey = sanitizeId(row.correctKey).toUpperCase();
    const optionKeys = parsedOptions.options.map((option) => option.key);
    if (!optionKeys.includes(correctKey)) {
      return this.buildErrorRow(
        base,
        'Đáp án đúng không khớp với danh sách đáp án.',
      );
    }

    try {
      const payload = await this.buildNormalizedImportPayload({
        category: input.category,
        editorInfo: input.editorInfo,
        payload: {
          content: row.content,
          options: parsedOptions.options.map((option) => ({
            ...option,
            isCorrect: option.key === correctKey,
          })),
          explanation: row.explanation,
          isLawUpdating: this.parseYesNo(row.isLawUpdating, false),
          isPriority: this.parseYesNo(row.isPriority, false),
          topicNumber: row.topicNumber,
          status: this.normalizeStatus(row.status),
        },
      });

      const duplicateKey = this.buildDuplicateKey(payload);
      if (input.seenInFile.has(duplicateKey)) {
        return this.buildErrorRow(base, 'Câu hỏi bị trùng trong file import.');
      }
      input.seenInFile.add(duplicateKey);

      const contentKey = this.buildContentKey(payload);
      const existing = input.existingIndex.byExactKey.get(duplicateKey);
      const sameContentCandidates =
        input.existingIndex.byContentKey.get(contentKey) || [];
      const hasSameContentConflict = sameContentCandidates.some(
        (candidate) => candidate.exactKey !== duplicateKey,
      );

      const operation = existing
        ? this.hasImportChanges(existing, payload)
          ? 'update'
          : 'skip'
        : 'create';

      return {
        ...base,
        status: operation === 'skip' ? 'skipped' : 'valid',
        operation,
        targetId: existing?.id || '',
        message: this.buildPreviewMessage({
          operation,
          hasSameContentConflict: !existing && hasSameContentConflict,
        }),
        payload,
        queueItem:
          operation === 'skip'
            ? null
            : {
                rowNumber: row.rowNumber,
                stt: row.stt,
                operation,
                targetId: existing?.id || '',
                payload,
              },
      };
    } catch (error) {
      return this.buildErrorRow(
        base,
        error instanceof Error
          ? error.message
          : 'Dữ liệu dòng import không hợp lệ.',
      );
    }
  }

  private async executeConfirmImport(
    category: ExamCategory,
    preview: any,
    editorInfo?: QuestionEditorInfo | null,
    approvalActor?: ApprovalActor,
    jobId?: string,
  ) {
    if (this.shouldQueueApproval()) {
      return this.executeConfirmApprovalImport({
        category,
        preview,
        editorInfo,
        approvalActor: this.requireApprovalActor(approvalActor),
        jobId,
      });
    }

    const importQueue = Array.isArray(preview?.importQueue)
      ? preview.importQueue
      : [];
    const results: any[] = [];
    for (let index = 0; index < importQueue.length; index += 1) {
      const item = importQueue[index];
      try {
        const checkedItem = await this.resolveQueueItemBeforePersist(
          category,
          item,
        );
        if (checkedItem.operation === 'skip') {
          results.push({
            rowNumber: item.rowNumber,
            stt: item.stt,
            operation: 'skip',
            status: 'skipped',
            message: checkedItem.message,
          });
          continue;
        }

        const saved =
          checkedItem.operation === 'update'
            ? await this.questionAdminService.updateByCategory(
                category,
                checkedItem.targetId,
                checkedItem.payload,
                editorInfo,
              )
            : await this.questionAdminService.createByCategory(
                category,
                checkedItem.payload,
                editorInfo,
              );

        results.push({
          rowNumber: item.rowNumber,
          stt: item.stt,
          operation: checkedItem.operation,
          status: 'success',
          questionId: saved.id,
        });
      } catch (error) {
        results.push({
          rowNumber: item.rowNumber,
          stt: item.stt,
          operation: item.operation,
          status: 'failed',
          message:
            error instanceof Error ? error.message : 'Không thể lưu câu hỏi.',
        });
      }

      if (jobId) {
        this.bulkActionJobStore.updateProgress(jobId, {
          stage: 'persisting',
          processed: index + 1,
          total: importQueue.length,
        });
      }
    }

    const summary = {
      total: results.length,
      created: results.filter(
        (item) => item.operation === 'create' && item.status === 'success',
      ).length,
      updated: results.filter(
        (item) => item.operation === 'update' && item.status === 'success',
      ).length,
      skipped: results.filter((item) => item.status === 'skipped').length,
      failed: results.filter((item) => item.status === 'failed').length,
    };
    return { summary, results };
  }

  private async executeConfirmApprovalImport(input: {
    category: ExamCategory;
    preview: any;
    editorInfo?: QuestionEditorInfo | null;
    approvalActor: ApprovalActor;
    jobId?: string;
  }) {
    const importQueue = Array.isArray(input.preview?.importQueue)
      ? input.preview.importQueue
      : [];
    const previewResults = Array.isArray(input.preview?.results)
      ? input.preview.results
      : [];

    // Mỗi lần confirm tạo một batch để nhóm các change request từ cùng file import.
    const batch = await this.approvalBatchService.createQuestionImportBatch({
      category: input.category,
      fileName: input.preview?.sourceFileName,
      sheetName: input.preview?.selectedSheet,
      createdBy: input.approvalActor,
      summary: {
        total: importQueue.length,
        createCount: importQueue.filter((item) => item.operation === 'create')
          .length,
        updateCount: importQueue.filter((item) => item.operation === 'update')
          .length,
        warningCount: previewResults.filter((item) => item.status === 'warning')
          .length,
        errorCount: previewResults.filter((item) => item.status === 'error')
          .length,
        skippedCount: previewResults.filter((item) => item.status === 'skipped')
          .length,
      },
    });

    const results: any[] = [];
    for (let index = 0; index < importQueue.length; index += 1) {
      const item = importQueue[index];
      try {
        const checkedItem = await this.resolveQueueItemBeforePersist(
          input.category,
          item,
        );
        if (checkedItem.operation === 'skip') {
          results.push({
            rowNumber: item.rowNumber,
            stt: item.stt,
            operation: 'skip',
            status: 'skipped',
            message: checkedItem.message,
          });
          continue;
        }

        // Stage từng dòng import qua approval để dữ liệu test và request luôn đồng bộ.
        const request = await this.approvalRequestService.createRequest({
          module: ChangeModule.QUESTION,
          operation:
            checkedItem.operation === 'update'
              ? ChangeOperation.UPDATE
              : ChangeOperation.CREATE,
          category: input.category,
          targetId:
            checkedItem.operation === 'update' ? checkedItem.targetId : '',
          batchId: batch.batchId,
          batchType: ChangeBatchType.IMPORT_QUESTION,
          batchOrder: index,
          batchStt: String(item.stt || item.rowNumber || ''),
          payload: {
            ...checkedItem.payload,
            category: input.category,
            ...(input.editorInfo ? { lastEditedBy: input.editorInfo } : {}),
          },
          requester: input.approvalActor,
        });

        results.push({
          rowNumber: item.rowNumber,
          stt: item.stt,
          operation: checkedItem.operation,
          status: 'queued',
          requestId: request.requestId,
          questionId: request.targetId || request.staging?.testTargetId || '',
          message:
            checkedItem.operation === 'update'
              ? 'Đã gửi duyệt cập nhật câu hỏi.'
              : 'Đã gửi duyệt tạo câu hỏi.',
        });
      } catch (error) {
        results.push({
          rowNumber: item.rowNumber,
          stt: item.stt,
          operation: item.operation,
          status: 'failed',
          message:
            error instanceof Error
              ? error.message
              : 'Không thể tạo yêu cầu duyệt câu hỏi.',
        });
      }

      if (input.jobId) {
        this.bulkActionJobStore.updateProgress(input.jobId, {
          stage: 'queueing_approval',
          processed: index + 1,
          total: importQueue.length,
        });
      }
    }

    const summary = {
      total: results.length,
      created: results.filter(
        (item) => item.operation === 'create' && item.status === 'queued',
      ).length,
      updated: results.filter(
        (item) => item.operation === 'update' && item.status === 'queued',
      ).length,
      skipped: results.filter((item) => item.status === 'skipped').length,
      failed: results.filter((item) => item.status === 'failed').length,
      queued: results.filter((item) => item.status === 'queued').length,
    };

    const refreshedBatch = await this.approvalBatchService.setImportBatchSummary(
      batch.batchId,
      {
        total: results.length,
        createCount: summary.created,
        updateCount: summary.updated,
        skippedCount: summary.skipped,
        errorCount: summary.failed,
      },
    );

    return {
      mode: 'approval',
      batch: refreshedBatch,
      summary,
      results,
    };
  }

  private async resolveQueueItemBeforePersist(
    category: ExamCategory,
    item: any,
  ) {
    const payload = await this.buildNormalizedImportPayload({
      category,
      payload: item.payload,
    });
    const duplicateKey = this.buildDuplicateKey(payload);
    const existingQuestions =
      await this.questionRepository.findDuplicateCandidatesByCategory(category);
    const existingIndex = this.buildExistingQuestionIndex(existingQuestions);
    const exactExisting = existingIndex.byExactKey.get(duplicateKey);

    // Bước confirm kiểm tra lại DB vì dữ liệu có thể đã thay đổi sau preview.
    if (item.operation === 'create') {
      if (exactExisting) {
        return {
          ...item,
          operation: 'skip',
          message:
            'Câu hỏi đã tồn tại sau thời điểm preview, bỏ qua dòng import.',
        };
      }
      return { ...item, payload };
    }

    if (item.operation === 'update') {
      const targetId = sanitizeId(item.targetId);
      const target = await this.questionRepository.findByCategoryAndId(
        category,
        targetId,
      );
      if (!target) {
        throw new NotFoundException('Không tìm thấy câu hỏi cần cập nhật.');
      }

      if (exactExisting && sanitizeId(exactExisting.id) !== targetId) {
        throw new BadRequestException(
          'Dữ liệu import trùng với một câu hỏi khác trong cùng danh mục.',
        );
      }

      return { ...item, payload };
    }

    return item;
  }

  private async buildNormalizedImportPayload(input: {
    category: ExamCategory;
    payload: any;
    editorInfo?: QuestionEditorInfo | null;
  }) {
    const cleanPayload = this.questionPayloadNormalizer.normalizeForSave(
      this.decodeImportPayload(input.payload),
      {
        category: input.category,
        requireFullPayload: true,
        editorInfo: input.editorInfo,
      },
    );
    const annotations =
      await this.dictionaryAnnotationService.buildQuestionAutoAnnotations(
        cleanPayload as any,
      );

    // Trả payload sạch kèm annotations; service lưu DB sẽ gắn marker đúng một lần.
    return {
      ...cleanPayload,
      annotations,
    };
  }

  private decodeImportPayload(payload: any) {
    return {
      ...payload,
      content: decodeTextWithAnnotationMarkup(payload?.content || '').text,
      explanation: decodeTextWithAnnotationMarkup(payload?.explanation || '')
        .text,
      options: (Array.isArray(payload?.options) ? payload.options : []).map(
        (option: any) => ({
          ...option,
          text: decodeTextWithAnnotationMarkup(option?.text || '').text,
        }),
      ),
    };
  }

  private buildExistingQuestionIndex(questions: any[]): ExistingQuestionIndex {
    const byExactKey = new Map<string, ExistingQuestionEntry>();
    const byContentKey = new Map<string, ExistingQuestionEntry[]>();

    for (const question of questions) {
      const data = question.toObject();
      const decodedQuestion = this.decodeImportPayload(data);
      const exactKey = this.buildDuplicateKey(decodedQuestion);
      const contentKey = this.buildContentKey(decodedQuestion);
      const entry: ExistingQuestionEntry = {
        id: data._id?.toString() || '',
        data,
        exactKey,
        contentKey,
      };

      if (exactKey && !byExactKey.has(exactKey)) {
        byExactKey.set(exactKey, entry);
      }
      if (contentKey) {
        byContentKey.set(contentKey, [
          ...(byContentKey.get(contentKey) || []),
          entry,
        ]);
      }
    }

    return { byExactKey, byContentKey };
  }

  private buildDuplicateKey(payload: any): string {
    return [
      this.questionPayloadNormalizer.normalizeDuplicateText(payload.content),
      this.questionPayloadNormalizer.buildOptionCompareKey(payload.options),
    ].join('|');
  }

  private buildContentKey(payload: any): string {
    return this.questionPayloadNormalizer.normalizeDuplicateText(
      payload.content,
    );
  }

  private hasImportChanges(existing: ExistingQuestionEntry, payload: any) {
    const current = existing.data || {};
    return (
      JSON.stringify(this.toComparable(current)) !==
      JSON.stringify(this.toComparable(payload))
    );
  }

  private toComparable(question: any) {
    const decodedQuestion = this.decodeImportPayload(question);
    return {
      content: this.questionPayloadNormalizer.normalizeDuplicateText(
        decodedQuestion.content,
      ),
      options: this.questionPayloadNormalizer.buildOptionCompareKey(
        decodedQuestion.options || [],
      ),
      explanation: String(decodedQuestion.explanation || '').trim(),
      topicNumber: Number(question.topicNumber || 0),
      status: question.status || QuestionStatus.ACTIVE,
      isLawUpdating: Boolean(question.isLawUpdating),
      isPriority: Boolean(question.isPriority),
      annotations: question.annotations || [],
    };
  }

  private buildPreviewSummary(results: any[]) {
    return {
      total: results.length,
      valid: results.filter((item) => item.status === 'valid').length,
      errors: results.filter((item) => item.status === 'error').length,
      skipped: results.filter((item) => item.status === 'skipped').length,
      createCount: results.filter((item) => item.operation === 'create').length,
      updateCount: results.filter((item) => item.operation === 'update').length,
    };
  }

  private buildPreviewMessage(input: {
    operation: string;
    hasSameContentConflict: boolean;
  }): string {
    if (input.operation === 'skip') {
      return 'Câu hỏi đã tồn tại và không có thay đổi.';
    }
    if (input.operation === 'update') {
      return 'Câu hỏi hợp lệ và sẽ cập nhật bản ghi hiện có.';
    }
    if (input.hasSameContentConflict) {
      return 'Câu hỏi hợp lệ; nội dung trùng với câu khác nhưng bộ đáp án khác nên sẽ tạo bản ghi mới.';
    }
    return 'Câu hỏi hợp lệ và sẽ được tạo mới.';
  }

  private normalizeStatus(value: unknown): QuestionStatus {
    const status = sanitizeId(value) || QuestionStatus.ACTIVE;
    if (Object.values(QuestionStatus).includes(status as QuestionStatus)) {
      return status as QuestionStatus;
    }
    throw new BadRequestException(
      'Status trong file import chỉ nhận active, inactive hoặc outDate.',
    );
  }

  private parseYesNo(value: unknown, defaultValue: boolean): boolean {
    const normalized = sanitizeId(value).toLowerCase();
    if (!normalized) return defaultValue;
    if (['yes', 'y', 'true', '1', 'co', 'có'].includes(normalized)) return true;
    if (['no', 'n', 'false', '0', 'khong', 'không'].includes(normalized)) {
      return false;
    }
    return defaultValue;
  }

  private buildErrorRow(base: any, message: string) {
    return {
      ...base,
      status: 'error',
      operation: 'none',
      message,
      queueItem: null,
    };
  }

  private shouldQueueApproval(): boolean {
    return this.approvalToggle.isEnabledFor(ChangeModule.QUESTION);
  }

  private requireApprovalActor(actor?: ApprovalActor): ApprovalActor {
    if (!actor?.id || !actor?.username) {
      throw new BadRequestException(
        'Thiếu thông tin người tạo yêu cầu duyệt.',
      );
    }
    return actor;
  }
}
