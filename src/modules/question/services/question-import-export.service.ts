import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BulkActionJobStoreService } from '../../../common/jobs/bulk-action-job-store.service';
import { decodeTextWithAnnotationMarkup } from '../../../common/utils/annotation-markup.util';
import { sanitizeId } from '../../../common/utils/text-sanitizer.util';
import { ExamCategory } from '../../exams/schemas/exam.schema';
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

@Injectable()
export class QuestionImportExportService {
  constructor(
    private readonly questionRepository: QuestionRepository,
    private readonly questionAdminService: QuestionAdminService,
    private readonly questionPayloadNormalizer: QuestionPayloadNormalizerService,
    private readonly questionSpreadsheetService: QuestionSpreadsheetService,
    private readonly questionImportPreviewStore: QuestionImportPreviewStoreService,
    private readonly bulkActionJobStore: BulkActionJobStoreService,
  ) {}

  /**
   * Tạo file mẫu import dùng chung cho màn admin.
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
      const rowResult = this.buildPreviewRow({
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
            preview.importQueue,
            input.editorInfo,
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
      preview.importQueue,
      input.editorInfo,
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

  private buildPreviewRow(input: {
    row: any;
    category: ExamCategory;
    existingIndex: Map<string, any>;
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
      const payload = this.questionPayloadNormalizer.normalizeForSave(
        {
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
        {
          category: input.category,
          requireFullPayload: true,
          editorInfo: input.editorInfo,
        },
      );

      const duplicateKey = this.buildDuplicateKey(payload);
      if (input.seenInFile.has(duplicateKey)) {
        return this.buildErrorRow(base, 'Câu hỏi bị trùng trong file import.');
      }
      input.seenInFile.add(duplicateKey);

      const existing = input.existingIndex.get(duplicateKey);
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
        message:
          operation === 'skip'
            ? 'Câu hỏi đã tồn tại và không có thay đổi.'
            : operation === 'update'
              ? 'Câu hỏi hợp lệ và sẽ cập nhật bản ghi hiện có.'
              : 'Câu hỏi hợp lệ và sẽ được tạo mới.',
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
    importQueue: any[],
    editorInfo?: QuestionEditorInfo | null,
    jobId?: string,
  ) {
    const results: any[] = [];
    for (let index = 0; index < importQueue.length; index += 1) {
      const item = importQueue[index];
      try {
        const saved =
          item.operation === 'update'
            ? await this.questionAdminService.updateByCategory(
                category,
                item.targetId,
                item.payload,
                editorInfo,
              )
            : await this.questionAdminService.createByCategory(
                category,
                item.payload,
                editorInfo,
              );

        results.push({
          rowNumber: item.rowNumber,
          stt: item.stt,
          operation: item.operation,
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
      failed: results.filter((item) => item.status === 'failed').length,
    };
    return { summary, results };
  }

  private buildExistingQuestionIndex(questions: any[]): Map<string, any> {
    const index = new Map<string, any>();
    for (const question of questions) {
      const data = question.toObject();
      const key = this.buildDuplicateKey({
        ...data,
        content: decodeTextWithAnnotationMarkup(data.content || '').text,
        explanation: decodeTextWithAnnotationMarkup(data.explanation || '')
          .text,
        options: (data.options || []).map((option: any) => ({
          ...option,
          text: decodeTextWithAnnotationMarkup(option.text || '').text,
        })),
      });
      if (key && !index.has(key)) {
        index.set(key, { id: data._id?.toString(), data });
      }
    }
    return index;
  }

  private buildDuplicateKey(payload: any): string {
    return [
      this.questionPayloadNormalizer.normalizeDuplicateText(payload.content),
      this.questionPayloadNormalizer.buildOptionCompareKey(payload.options),
    ].join('|');
  }

  private hasImportChanges(existing: any, payload: any): boolean {
    const current = existing.data || {};
    return (
      JSON.stringify(this.toComparable(current)) !==
      JSON.stringify(this.toComparable(payload))
    );
  }

  private toComparable(question: any) {
    return {
      content: this.questionPayloadNormalizer.normalizeDuplicateText(
        decodeTextWithAnnotationMarkup(question.content || '').text,
      ),
      options: this.questionPayloadNormalizer.buildOptionCompareKey(
        question.options || [],
      ),
      explanation: decodeTextWithAnnotationMarkup(
        question.explanation || '',
      ).text.trim(),
      topicNumber: Number(question.topicNumber || 0),
      status: question.status || QuestionStatus.ACTIVE,
      isLawUpdating: Boolean(question.isLawUpdating),
      isPriority: Boolean(question.isPriority),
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
}
