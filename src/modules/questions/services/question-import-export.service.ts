import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BulkActionJobStoreService } from '../../../common/jobs/bulk-action-job-store.service';
import { decodeTextWithAnnotationMarkup } from '../../../common/utils/annotation-markup.util';
import { sanitizeId } from '../../../common/utils/text-sanitizer.util';
import {
  AutoAnnotationDictionaryItem,
  DictionaryAnnotationService,
} from 'src/modules/dictionaries/public-api';
import { ExamCategory } from 'src/modules/exams/public-api';
import {
  ApprovalActor,
  ApprovalBatchService,
  ApprovalModuleToggleService,
  ApprovalRequestService,
  ChangeBatchType,
  ChangeModule,
  ChangeOperation,
  ChangeStatus,
  ChangeRequestRepository,
} from 'src/modules/approval/public-api';
import { QuestionStatus, QuestionLanguage } from '../schemas/question.schema';
import { QuestionRepository } from '../repositories/question.repository';
import { CurrentUserEditorInfo } from '../../../common/utils/current-user-editor.util';
import { QuestionService } from './question.service';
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
    private readonly questionService: QuestionService,
    private readonly questionPayloadNormalizer: QuestionPayloadNormalizerService,
    private readonly questionSpreadsheetService: QuestionSpreadsheetService,
    private readonly questionImportPreviewStore: QuestionImportPreviewStoreService,
    private readonly bulkActionJobStore: BulkActionJobStoreService,
    private readonly dictionaryAnnotationService: DictionaryAnnotationService,
    private readonly approvalToggle: ApprovalModuleToggleService,
    private readonly approvalRequestService: ApprovalRequestService,
    private readonly approvalBatchService: ApprovalBatchService,
    private readonly changeRequestRepository: ChangeRequestRepository,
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
    editorInfo?: CurrentUserEditorInfo | null;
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
      await this.questionRepository.findLeanDuplicateCandidatesByCategory(
        category,
      );
    const existingIndex = this.buildExistingQuestionIndex(existingQuestions);

    const productionQuestions =
      await this.questionRepository.findLeanDuplicateCandidatesInProductionByCategory(
        category,
      );
    const productionIndex = this.buildExistingQuestionIndex(
      productionQuestions as any,
    );

    const pendingRequestsRaw =
      await this.changeRequestRepository.findPendingByModuleAndCategory(
        ChangeModule.QUESTION,
        category,
      );
    const pendingRequests = new Map<string, any>(
      pendingRequestsRaw
        .map((req) => {
          const payload = req.payload as any;
          if (!payload) return ['', req] as [string, any];
          // Ensure options text is decoded for comparison if needed, but buildDuplicateKey already calls normalize
          const duplicateKey = this.buildDuplicateKey(payload);
          return [duplicateKey, req] as [string, any];
        })
        .filter(([key]) => Boolean(key)),
    );

    const seenInFile = new Set<string>();

    const autoAnnotationDictionaries =
      await this.dictionaryAnnotationService.getAutoAnnotationDictionaries();

    const results: any[] = [];
    const importQueue: any[] = [];
    for (const row of parsed.rows) {
      const rowResult = await this.buildPreviewRow({
        row,
        category,
        existingIndex,
        productionIndex,
        pendingRequests,
        seenInFile,
        editorInfo: input.editorInfo,
        autoAnnotationDictionaries,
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
      availableSheets: parsed.availableSheets,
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
    editorInfo?: CurrentUserEditorInfo | null;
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
    productionIndex: ExistingQuestionIndex;
    pendingRequests: Map<string, any>;
    seenInFile: Set<string>;
    editorInfo?: CurrentUserEditorInfo | null;
    autoAnnotationDictionaries?: AutoAnnotationDictionaryItem[];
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

    const parsedTranslations: Record<string, any> = {};
    const translationsInput = row.translations || {};

    for (const [lang, t] of Object.entries(translationsInput)) {
      const parsedOptions = this.questionSpreadsheetService.parseOptionsCell(
        (t as any).optionsText,
      );
      if (parsedOptions.error) {
        return this.buildErrorRow(
          base,
          `Lỗi ở bản dịch ${lang}: ${parsedOptions.error}`,
        );
      }
      parsedTranslations[lang] = {
        content: (t as any).content,
        answers: parsedOptions.options,
        explanation: (t as any).explanation,
      };
    }

    const correctKey = sanitizeId(row.correctKey).toUpperCase();
    const viAnswers = parsedTranslations['vi']?.answers || [];
    const optionKeys = viAnswers.map((option: any) => option.key);
    if (viAnswers.length > 0 && !optionKeys.includes(correctKey)) {
      return this.buildErrorRow(
        base,
        'Đáp án đúng không khớp với danh sách đáp án trong bản dịch tiếng Việt.',
      );
    }

    try {
      const payload = await this.buildNormalizedImportPayload({
        category: input.category,
        editorInfo: input.editorInfo,
        autoAnnotationDictionaries: input.autoAnnotationDictionaries,
        payload: {
          translations: parsedTranslations,
          correctAnswerId: correctKey,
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

      // So sánh dữ liệu để quyết định hành động (Field-level diffing)

      let operation = 'create';
      let message = '';
      const changedFields: string[] = [];

      // 1. Kiểm tra request chờ duyệt
      if (input.pendingRequests.has(duplicateKey)) {
        operation = 'skip';
        message = 'Đã có request chờ duyệt cho câu hỏi này, tạm thời bỏ qua.';
      }
      // 2. Kiểm tra lệch pha production (có ở production nhưng không có ở test)
      else if (
        !existing &&
        input.productionIndex.byExactKey.has(duplicateKey)
      ) {
        operation = 'skip';
        message =
          'Đã tồn tại trên production nhưng chưa đồng bộ sang server test, tạm thời bỏ qua.';
      }
      // 3. Xử lý update hoặc skip nếu có ở test
      else if (existing) {
        // Kiểm tra xem người dùng có thực sự nhập các trường metadata chung không
        // Dùng !== undefined và !== '' để phân biệt cột bị xóa (undefined) hoặc ô bị bỏ trống ('')
        const hasLawUpdatingInput =
          row.isLawUpdating !== undefined && row.isLawUpdating !== '';
        const hasPriorityInput =
          row.isPriority !== undefined && row.isPriority !== '';
        const hasStatusInput = row.status !== undefined && row.status !== '';

        // Hàm hỗ trợ chuẩn hóa nội dung văn bản đáp án để so sánh (loại bỏ khoảng trắng thừa, ignore case)
        const buildTextOnlyKey = (opts: any[]) =>
          opts
            .map((o) => {
              const rawText = decodeTextWithAnnotationMarkup(o.text || '').text;
              return `${o.key || o.id}:${this.questionPayloadNormalizer.normalizeDuplicateText(rawText)}`;
            })
            .sort()
            .join('|');

        // 1. Duyệt qua toàn bộ các ngôn ngữ được import từ file Excel để tự động quét thay đổi
        for (const [lang, tPayload] of Object.entries(parsedTranslations)) {
          const tExisting = this.getTranslation(existing.data, lang);
          // Để thân thiện với người dùng, tiếng Việt không cần gắn suffix (hợp lệ với logic cũ)
          const langLabel =
            lang === 'vi' ? '' : ` bản dịch ${lang.toUpperCase()}`;
          const isVi = lang === 'vi';

          // Lấy object payload đã được chuẩn hóa để an toàn cập nhật lại dữ liệu fallback nếu cần
          const payloadTranslation =
            this.getTranslation(payload, lang) ||
            this.getTranslation(payload, lang.toLowerCase());

          // Kiểm tra xem admin có nhập nội dung vào ô giải thích của ngôn ngữ này không
          const pldAny = tPayload;
          const hasExplanationInput =
            pldAny?.explanation !== undefined && pldAny?.explanation !== '';

          // 1.1 So sánh nội dung câu hỏi (đối với ngôn ngữ phụ, admin có thể bổ sung nội dung câu hỏi mới)
          if (!isVi) {
            const decodedExistingContent = decodeTextWithAnnotationMarkup(
              tExisting?.content || '',
            ).text;
            const decodedPayloadContent = decodeTextWithAnnotationMarkup(
              pldAny?.content || '',
            ).text;
            const existingContent =
              this.questionPayloadNormalizer.normalizeDuplicateText(
                decodedExistingContent,
              );
            const payloadContent =
              this.questionPayloadNormalizer.normalizeDuplicateText(
                decodedPayloadContent,
              );

            if (payloadContent && payloadContent !== existingContent) {
              changedFields.push(`nội dung${langLabel}`);
            }
          }

          // 1.2 So sánh giải thích (hỗ trợ cho tất cả ngôn ngữ)
          const decodedExistingExp = decodeTextWithAnnotationMarkup(
            tExisting?.explanation || '',
          ).text;
          const decodedPayloadExp = decodeTextWithAnnotationMarkup(
            pldAny?.explanation || '',
          ).text;
          const existingExplanation =
            this.questionPayloadNormalizer.normalizeDuplicateText(
              decodedExistingExp,
            );
          const payloadExplanation =
            this.questionPayloadNormalizer.normalizeDuplicateText(
              decodedPayloadExp,
            );
          if (
            hasExplanationInput &&
            payloadExplanation !== existingExplanation
          ) {
            changedFields.push(`giải thích${langLabel}`);
          }

          // 1.3 So sánh danh sách đáp án
          const existingOptions = tExisting?.answers || [];
          const payloadOptions = pldAny?.answers || [];
          // Với ngôn ngữ phụ, chỉ báo thay đổi nếu có nội dung đáp án (để tránh trường hợp người dùng không khai báo đáp án trong file)
          if (isVi || payloadOptions.length > 0) {
            const optionSetChanged =
              buildTextOnlyKey(existingOptions) !==
              buildTextOnlyKey(payloadOptions);
            if (optionSetChanged) {
              changedFields.push(`danh sách đáp án${langLabel}`);
            }
          }

          // 1.4 Phục hồi dữ liệu cũ an toàn
          // Nếu ô giải thích bị bỏ trống trong file Excel, tự động lấy lại giải thích từ DB để không bị mất
          if (
            !hasExplanationInput &&
            payloadTranslation &&
            tExisting?.explanation
          ) {
            payloadTranslation.explanation = tExisting.explanation;
          }
          // Nếu danh sách đáp án ngôn ngữ phụ bị bỏ trống trong Excel nhưng DB có, tự động giữ lại đáp án cũ
          if (
            !isVi &&
            payloadOptions.length === 0 &&
            payloadTranslation &&
            existingOptions.length > 0
          ) {
            payloadTranslation.answers = existingOptions;
          }
        }

        // 2. So sánh đáp án đúng (metadata dùng chung nên chỉ cần check 1 lần trên root payload)
        const existingCorrect = String(
          existing.data.correctAnswerId || '',
        ).toUpperCase();
        const payloadCorrect = String(
          payload.correctAnswerId || '',
        ).toUpperCase();
        if (existingCorrect !== payloadCorrect) {
          changedFields.push('đáp án đúng');
        }

        // 3. So sánh trạng thái sửa đổi văn bản pháp luật
        if (
          hasLawUpdatingInput &&
          Boolean(payload.isLawUpdating) !==
            Boolean(existing.data.isLawUpdating)
        ) {
          changedFields.push('sửa đổi');
        }

        // 4. So sánh trạng thái ưu tiên xuất hiện
        if (
          hasPriorityInput &&
          Boolean(payload.isPriority) !== Boolean(existing.data.isPriority)
        ) {
          changedFields.push('ưu tiên');
        }

        // 5. So sánh trạng thái hoạt động (Active/Inactive)
        const existingStatus = String(
          existing.data.status || QuestionStatus.ACTIVE,
        ).toLowerCase();
        const payloadStatus = String(
          payload.status || QuestionStatus.ACTIVE,
        ).toLowerCase();
        if (hasStatusInput && payloadStatus !== existingStatus) {
          changedFields.push('trạng thái');
        }

        // 6. Ra quyết định (Operation) dựa trên tổng hợp các trường đã thay đổi
        if (changedFields.length === 0) {
          operation = 'skip';
          message =
            'Đã tồn tại trong dữ liệu hệ thống đang hiệu lực (trùng theo nội dung và đáp án), không có dữ liệu cần cập nhật nên bỏ qua.';
        } else {
          operation = 'update';
          // Dùng Set để loại bỏ các nhãn trùng lặp nếu có logic chồng chéo
          const uniqueChangedFields = Array.from(new Set(changedFields));
          message = `Đã tồn tại trong dữ liệu hệ thống đang hiệu lực (trùng theo nội dung và đáp án), sẽ cập nhật ${uniqueChangedFields.join(', ')} khi xác nhận.`;

          // Phục hồi lại dữ liệu cũ cho các trường metadata chung nếu file Excel bỏ trống
          if (!hasLawUpdatingInput) {
            payload.isLawUpdating = Boolean(existing.data.isLawUpdating);
          }
          if (!hasPriorityInput) {
            payload.isPriority = Boolean(existing.data.isPriority);
          }
          if (!hasStatusInput) {
            payload.status = existing.data.status || QuestionStatus.ACTIVE;
          }
        }
      } else {
        operation = 'create';
        message = hasSameContentConflict
          ? 'Nội dung câu hỏi trùng với dữ liệu đang hiệu lực nhưng bộ đáp án khác nhau nên sẽ tạo câu hỏi mới.'
          : 'Câu hỏi hợp lệ và sẽ được tạo mới.';
      }

      return {
        ...base,
        status: operation === 'skip' ? 'skipped' : 'valid',
        operation,
        targetId: existing?.id || '',
        message,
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
    editorInfo?: CurrentUserEditorInfo | null,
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
    const autoAnnotationDictionaries =
      await this.dictionaryAnnotationService.getAutoAnnotationDictionaries();

    // FETCH 1 LẦN DUY NHẤT ĐỂ TRÁNH N+1 QUERY
    const existingQuestions =
      await this.questionRepository.findLeanDuplicateCandidatesByCategory(
        category,
      );
    const existingIndex = this.buildExistingQuestionIndex(existingQuestions);
    const existingQuestionsById = new Map(
      existingQuestions.map((q) => [String(q._id), q]),
    );

    const results: any[] = [];
    const CONCURRENCY_LIMIT = 5;

    const processItem = async (item: any, index: number) => {
      try {
        const checkedItem = await this.resolveQueueItemBeforePersist(
          category,
          item,
          existingIndex,
          existingQuestionsById,
          autoAnnotationDictionaries,
        );
        if (checkedItem.operation === 'skip') {
          results.push({
            rowNumber: item.rowNumber,
            stt: item.stt,
            operation: 'skip',
            status: 'skipped',
            message: checkedItem.message,
          });
          return;
        }

        // Tùy theo operation được xác định ở bước preview, gọi hàm tương ứng trong QuestionService.
        // Ở đây chúng ta truyền undefined cho approvalActor vì nếu luồng đi vào nhánh này,
        // nghĩa là tính năng duyệt đang bị tắt (hoặc bypass).
        // Biến editorInfo được truyền thẳng vào để lưu vết Audit (lastEditedBy).
        const saved =
          checkedItem.operation === 'update'
            ? await this.questionService.update(
                checkedItem.targetId,
                checkedItem.payload,
                undefined, // Bypass approvalActor
                editorInfo,
              )
            : await this.questionService.create(
                checkedItem.payload,
                undefined, // Bypass approvalActor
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
          status: 'error',
          message:
            error instanceof Error ? error.message : 'Không thể lưu câu hỏi.',
        });
      }

      if (jobId) {
        this.bulkActionJobStore.updateProgress(jobId, {
          stage: 'persisting',
          processed: results.length,
          total: importQueue.length,
        });
      }
    };

    for (let i = 0; i < importQueue.length; i += CONCURRENCY_LIMIT) {
      const chunk = importQueue.slice(i, i + CONCURRENCY_LIMIT);
      await Promise.all(chunk.map((item, idx) => processItem(item, i + idx)));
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
      errors: results.filter((item) => item.status === 'error').length,
    };
    return { summary, results };
  }

  private async executeConfirmApprovalImport(input: {
    category: ExamCategory;
    preview: any;
    editorInfo?: CurrentUserEditorInfo | null;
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

    const autoAnnotationDictionaries =
      await this.dictionaryAnnotationService.getAutoAnnotationDictionaries();

    // FETCH 1 LẦN DUY NHẤT ĐỂ TRÁNH N+1 QUERY
    const existingQuestions =
      await this.questionRepository.findLeanDuplicateCandidatesByCategory(
        input.category,
      );
    const existingIndex = this.buildExistingQuestionIndex(existingQuestions);
    const existingQuestionsById = new Map(
      existingQuestions.map((q) => [String(q._id), q]),
    );

    const results: any[] = [];
    const CONCURRENCY_LIMIT = 5;

    const processItem = async (item: any, index: number) => {
      try {
        const checkedItem = await this.resolveQueueItemBeforePersist(
          input.category,
          item,
          existingIndex,
          existingQuestionsById,
          autoAnnotationDictionaries,
        );
        if (checkedItem.operation === 'skip') {
          results.push({
            rowNumber: item.rowNumber,
            stt: item.stt,
            operation: 'skip',
            status: 'skipped',
            message: checkedItem.message,
          });
          return;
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
          status: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Không thể tạo yêu cầu duyệt câu hỏi.',
        });
      }

      if (input.jobId) {
        this.bulkActionJobStore.updateProgress(input.jobId, {
          stage: 'queueing_approval',
          processed: results.length,
          total: importQueue.length,
        });
      }
    };

    for (let i = 0; i < importQueue.length; i += CONCURRENCY_LIMIT) {
      const chunk = importQueue.slice(i, i + CONCURRENCY_LIMIT);
      await Promise.all(chunk.map((item, idx) => processItem(item, i + idx)));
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
      errors: results.filter((item) => item.status === 'error').length,
      queued: results.filter((item) => item.status === 'queued').length,
    };

    const refreshedBatch =
      await this.approvalBatchService.setImportBatchSummary(batch.batchId, {
        total: results.length,
        createCount: summary.created,
        updateCount: summary.updated,
        skippedCount: summary.skipped,
        errorCount: summary.errors,
      });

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
    existingIndex: ExistingQuestionIndex,
    existingQuestionsById: Map<string, any>,
    autoAnnotationDictionaries?: AutoAnnotationDictionaryItem[],
  ) {
    const payload = await this.buildNormalizedImportPayload({
      category,
      payload: item.payload,
      autoAnnotationDictionaries,
    });
    const duplicateKey = this.buildDuplicateKey(payload);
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
      const target = existingQuestionsById.get(targetId);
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
    editorInfo?: CurrentUserEditorInfo | null;
    autoAnnotationDictionaries?: AutoAnnotationDictionaryItem[];
  }) {
    const cleanPayload = this.questionPayloadNormalizer.normalizeForSave(
      this.decodeImportPayload(input.payload),
      {
        category: input.category,
        requireFullPayload: true,
        editorInfo: input.editorInfo,
      },
    );
    const languageAnnotations =
      await this.dictionaryAnnotationService.buildQuestionAutoAnnotations(
        cleanPayload as any,
        input.autoAnnotationDictionaries,
      );

    if ((cleanPayload as any).translations) {
      for (const lang of Object.keys((cleanPayload as any).translations)) {
        if ((cleanPayload as any).translations[lang]) {
          (cleanPayload as any).translations[lang].annotations =
            languageAnnotations[lang] || [];
        }
      }
    }

    return cleanPayload;
  }

  private decodeImportPayload(payload: any) {
    const translations = this.objectFromTranslations(payload?.translations);
    const decodedTranslations: Record<string, any> = {};

    for (const [lang, t] of Object.entries(translations)) {
      decodedTranslations[lang] = {
        ...t,
        content: decodeTextWithAnnotationMarkup(t?.content || '').text,
        explanation: decodeTextWithAnnotationMarkup(t?.explanation || '').text,
        answers: (Array.isArray(t?.answers) ? t.answers : []).map(
          (option: any) => ({
            ...option,
            text: decodeTextWithAnnotationMarkup(option?.text || '').text,
          }),
        ),
      };
    }

    return {
      ...payload,
      translations: decodedTranslations,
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

  private getTranslation(question: any, language: string) {
    const translations = question?.translations;
    if (!translations) return null;
    if (translations instanceof Map) return translations.get(language);
    return translations[language] || null;
  }

  private objectFromTranslations(input: unknown): Record<string, any> {
    if (!input) return {};
    if (input instanceof Map) return Object.fromEntries(input.entries());
    if (typeof input === 'object') return input as Record<string, any>;
    return {};
  }

  private buildExistingQuestionIndex(questions: any[]): ExistingQuestionIndex {
    const byExactKey = new Map<string, ExistingQuestionEntry>();
    const byContentKey = new Map<string, ExistingQuestionEntry[]>();

    for (const question of questions) {
      const data =
        typeof question.toObject === 'function'
          ? question.toObject()
          : question;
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
    const viTranslation =
      this.getTranslation(payload, QuestionLanguage.VI) ||
      this.getTranslation(payload, 'vi');
    if (!viTranslation) return '';

    return [
      this.questionPayloadNormalizer.normalizeDuplicateText(
        viTranslation.content,
      ),
      this.questionPayloadNormalizer.buildOptionCompareKey(
        viTranslation.answers,
      ),
    ].join('|');
  }

  private buildContentKey(payload: any): string {
    const viTranslation =
      this.getTranslation(payload, QuestionLanguage.VI) ||
      this.getTranslation(payload, 'vi');
    if (!viTranslation) return '';

    return this.questionPayloadNormalizer.normalizeDuplicateText(
      viTranslation.content,
    );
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

  private shouldQueueApproval(): boolean {
    return this.approvalToggle.isEnabledFor(ChangeModule.QUESTION);
  }

  private requireApprovalActor(actor?: ApprovalActor): ApprovalActor {
    if (!actor?.id || !actor?.username) {
      throw new BadRequestException('Thiếu thông tin người tạo yêu cầu duyệt.');
    }
    return actor;
  }
}
