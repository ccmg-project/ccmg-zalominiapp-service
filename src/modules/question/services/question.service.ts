import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { decodeTextWithAnnotationMarkup } from '../../../common/utils/annotation-markup.util';
import {
  type IStorageService,
  STORAGE_SERVICE,
} from '../../../common/storage/storage.interface';
import {
  Exam,
  ExamCategory,
  ExamDocument,
} from '../../exams/schemas/exam.schema';
import {
  ChangeModule,
  ChangeOperation,
} from '../../approval/constants/approval.constants';
import { ApprovalActor } from '../../approval/contracts/approval-handler.interface';
import { ApprovalModuleToggleService } from '../../approval/core/approval-module-toggle.service';
import { ApprovalRequestService } from '../../approval/core/approval-request.service';
import {
  QuestionAnnotationField,
  QuestionDocument,
  QuestionLanguage,
  QuestionStatus,
} from '../schemas/question.schema';
import { CreateQuestionDto } from '../dto/request/create-question.request.dto';
import { CheckDuplicateQuestionRequestDto } from '../dto/request/check-duplicate-question.request.dto';
import { UpdateQuestionDto } from '../dto/request/update-question.request.dto';
import { QuestionRepository } from '../repositories/question.repository';
import { QuestionPayloadNormalizerService } from './question-payload-normalizer.service';

interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type QuestionResponse = Record<string, any> & {
  audioKey?: string;
  audioPresignedUrl?: string;
};

const DEFAULT_QUESTION_LANGUAGE = QuestionLanguage.VI;
const SUPPORTED_QUESTION_LANGUAGES = Object.values(QuestionLanguage);

export interface QuestionDuplicateCheckResponse {
  exists: boolean;
  duplicateId?: string;
  message?: string;
}

@Injectable()
export class QuestionService {
  constructor(
    private readonly questionRepository: QuestionRepository,
    private readonly questionPayloadNormalizer: QuestionPayloadNormalizerService,
    private readonly approvalToggle: ApprovalModuleToggleService,
    private readonly approvalRequestService: ApprovalRequestService,
    @InjectModel(Exam.name)
    private readonly examModel: Model<ExamDocument>,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
  ) {}

  /**
   * Tạo câu hỏi theo API `/v1/questions`, dùng cùng rule chuẩn hóa với API admin.
   */
  async create(
    createQuestionDto: CreateQuestionDto,
    approvalActor?: ApprovalActor,
  ): Promise<QuestionResponse> {
    if (this.shouldQueueApproval()) {
      return this.approvalRequestService.createRequest({
        module: ChangeModule.QUESTION,
        operation: ChangeOperation.CREATE,
        category: createQuestionDto.category,
        payload: createQuestionDto as unknown as Record<string, unknown>,
        requester: this.requireApprovalActor(approvalActor),
      }) as Promise<QuestionResponse>;
    }

    const normalizedPayload = this.questionPayloadNormalizer.normalizeForSave(
      createQuestionDto,
      {
        requireFullPayload: true,
      },
    );

    const duplicate = await this.findDuplicateCandidate(
      normalizedPayload.category as ExamCategory,
      normalizedPayload.translations as any,
      undefined,
      normalizedPayload.correctAnswerId
    );

    if (duplicate) {
      throw new BadRequestException('Câu hỏi này đã tồn tại trong danh mục hiện tại.');
    }
    const question = await this.questionRepository.create(normalizedPayload);
    return this.appendPresignedUrl(question);
  }

  /**
   * Tìm câu hỏi có nội dung và đáp án trùng lặp trong cùng danh mục.
   */
  async findDuplicateCandidate(
    category: ExamCategory,
    translations: Record<string, any>,
    excludeId?: string,
    correctAnswerId?: string,
  ): Promise<QuestionDocument | null> {
    const normalizedPayload = this.questionPayloadNormalizer.normalizeForSave(
      { translations, category, correctAnswerId },
      { requireFullPayload: false },
    );
    const translationsMap = this.objectFromTranslations(normalizedPayload.translations);
    const viTranslation = translationsMap[QuestionLanguage.VI];
    if (!viTranslation) return null;

    const incomingContentKey =
      this.questionPayloadNormalizer.normalizeDuplicateText(
        viTranslation.content,
      );
    const incomingOptionKey =
      this.questionPayloadNormalizer.buildOptionCompareKey(
        viTranslation.answers as any[],
      );
    const normalizedCategory = normalizedPayload.category;
    const incomingCorrectAnswerId = normalizedPayload.correctAnswerId;

    if (!incomingContentKey || !normalizedCategory) {
      return null;
    }

    const candidates =
      await this.questionRepository.findLeanDuplicateCandidatesByCategory(
        normalizedCategory,
        excludeId,
      );

    return (
      candidates.find((candidate) => {
        const candidateVi = this.resolveTranslation(
          candidate,
          DEFAULT_QUESTION_LANGUAGE,
        );
        const decodedContent = decodeTextWithAnnotationMarkup(
          candidateVi?.content || candidate.content || '',
        ).text;
        const candidateContentKey =
          this.questionPayloadNormalizer.normalizeDuplicateText(decodedContent);
        const candidateOptionKey =
          this.questionPayloadNormalizer.buildOptionCompareKey(
            this.toComparableOptions(candidate, candidateVi),
          );

        return (
          candidateContentKey === incomingContentKey &&
          candidateOptionKey === incomingOptionKey &&
          candidate.correctAnswerId === incomingCorrectAnswerId
        );
      }) || null
    );
  }

  /**
   * Kiểm tra trùng nội dung và bộ đáp án ở backend để FE không phải tải toàn bộ danh sách câu hỏi.
   */
  async checkDuplicate(
    dto: CheckDuplicateQuestionRequestDto,
  ): Promise<QuestionDuplicateCheckResponse> {
    if (!dto.category) {
      throw new BadRequestException('Danh mục câu hỏi không hợp lệ.');
    }

    const duplicate = await this.findDuplicateCandidate(
      dto.category,
      dto.translations,
      dto.excludeId,
      dto.correctAnswerId,
    );

    if (!duplicate) {
      return { exists: false };
    }

    return {
      exists: true,
      duplicateId: String(duplicate._id),
      message: 'Câu hỏi này đã tồn tại trong danh mục hiện tại.',
    };
  }

  /**
   * GET list là nguồn chính của BE chủ, chỉ bổ sung filter để admin dùng lại.
   */
  async findAll(
    filter: {
      category?: ExamCategory;
      status?: QuestionStatus;
      topicNumber?: number;
      keyword?: string;
    } = {},
    page: number = 1,
    limit: number = 10,
    language?: string,
  ): Promise<{ data: QuestionResponse[]; meta: PaginationMeta }> {
    const normalizedPage = Math.max(Number(page) || 1, 1);
    const normalizedLimit = Math.max(Number(limit) || 10, 1);
    // Khi approval bật, request DELETE đã stage cần được ẩn khỏi danh sách quản trị dù production chưa apply.
    const excludedDeleteTargetIds = this.shouldQueueApproval()
      ? await this.approvalRequestService.findActiveDeleteTargetIds({
          module: ChangeModule.QUESTION,
          category: filter.category,
        })
      : [];
    const { data, total } = await this.questionRepository.findAll(
      {
        ...filter,
        excludeIds: excludedDeleteTargetIds,
      },
      normalizedPage,
      normalizedLimit,
    );

    return {
      data: await this.appendExamUsage(
        await this.appendPresignedUrls(data, language),
      ),
      meta: {
        total,
        page: normalizedPage,
        limit: normalizedLimit,
        totalPages: Math.ceil(total / normalizedLimit),
      },
    };
  }

  /**
   * Lấy document thô cho các module cần xử lý nghiệp vụ nội bộ.
   */
  async findOne(id: string): Promise<QuestionDocument> {
    return this.getQuestionOrThrow(id);
  }

  /**
   * Lấy chi tiết kèm URL audio tạm thời để FE phát được file private.
   */
  async findOneWithPresignedUrl(
    id: string,
    language?: string,
  ): Promise<QuestionResponse> {
    const question = await this.getQuestionOrThrow(id);
    return this.appendPresignedUrl(question, language);
  }

  /**
   * Lấy danh sách theo category cho các module tạo đề/tính toán đang phụ thuộc.
   */
  async findByCategory(category: ExamCategory): Promise<QuestionDocument[]> {
    return this.questionRepository.findByCategory(category);
  }

  /**
   * Lấy câu hỏi luyện thi ngẫu nhiên theo chuyên đề, chỉ lấy trạng thái active.
   */
  async findRandomByTopicNumber(
    topicNumber: number,
    limit: number = 20,
    language?: string,
  ): Promise<QuestionResponse[]> {
    const questions = await this.questionRepository.findRandomByTopicNumber(
      topicNumber,
      Math.max(Number(limit) || 20, 1),
    );
    return this.appendPresignedUrls(questions, language);
  }

  /**
   * Cập nhật theo API `/v1/questions/:id`, giữ hướng REST hiện tại của BE chủ.
   */
  async update(
    id: string,
    updateQuestionDto: UpdateQuestionDto,
    approvalActor?: ApprovalActor,
  ): Promise<QuestionResponse> {
    const existingQuestion = await this.getQuestionOrThrow(id);
    if (this.shouldQueueApproval()) {
      return this.approvalRequestService.createRequest({
        module: ChangeModule.QUESTION,
        operation: ChangeOperation.UPDATE,
        category: existingQuestion.category,
        targetId: id,
        payload: updateQuestionDto as unknown as Record<string, unknown>,
        requester: this.requireApprovalActor(approvalActor),
      }) as Promise<QuestionResponse>;
    }

    const normalizedPayload = this.questionPayloadNormalizer.normalizeForSave(
      updateQuestionDto,
      {
        fallback: existingQuestion.toObject(),
        requireBusinessChanges: true,
      },
    );

    const duplicate = await this.findDuplicateCandidate(
      normalizedPayload.category as ExamCategory,
      normalizedPayload.translations as any,
      id,
      normalizedPayload.correctAnswerId
    );

    if (duplicate) {
      throw new BadRequestException('Câu hỏi này đã tồn tại trong danh mục hiện tại.');
    }

    const updatedQuestion = await this.questionRepository.update(
      id,
      normalizedPayload,
    );
    if (!updatedQuestion) {
      throw new NotFoundException('Không tìm thấy câu hỏi.');
    }

    return this.appendPresignedUrl(updatedQuestion);
  }

  /**
   * Xóa theo API hiện tại của BE chủ.
   */
  async remove(
    id: string,
    approvalActor?: ApprovalActor,
  ): Promise<QuestionDocument | QuestionResponse> {
    this.assertValidObjectId(id);
    if (this.shouldQueueApproval()) {
      const existingQuestion = await this.getQuestionOrThrow(id);
      return this.approvalRequestService.createRequest({
        module: ChangeModule.QUESTION,
        operation: ChangeOperation.DELETE,
        category: existingQuestion.category,
        targetId: id,
        payload: { deleted: true },
        requester: this.requireApprovalActor(approvalActor),
      }) as Promise<QuestionResponse>;
    }

    const deletedQuestion = await this.questionRepository.delete(id);
    if (!deletedQuestion) {
      throw new NotFoundException('Không tìm thấy câu hỏi.');
    }
    return deletedQuestion;
  }

  /**
   * Gắn URL đọc tạm thời cho câu hỏi và audio từng lựa chọn.
   */
  async appendPresignedUrl(
    question: QuestionDocument | any,
    language?: string,
  ): Promise<QuestionResponse> {
    // flattenMaps: true để chuyển Map type của Mongoose thành plain object,
    const data =
      typeof question?.toObject === 'function'
        ? question.toObject({ flattenMaps: true })
        : question;
    const result = this.mapQuestionForResponse(data, language);

    if (result.audioKey) {
      result.audioPresignedUrl = await this.storageService.generatePresignedUrl(
        result.audioKey,
      );
    }

    if (Array.isArray(result.options)) {
      result.options = await Promise.all(
        result.options.map(async (option: any) => {
          if (!option.audioKey) return option;

          return {
            ...option,
            audioPresignedUrl: await this.storageService.generatePresignedUrl(
              option.audioKey,
            ),
          };
        }),
      );
    }

    return result;
  }

  /**
   * Gắn URL tạm thời cho danh sách câu hỏi.
   */
  async appendPresignedUrls(
    questions: Array<QuestionDocument | any>,
    language?: string,
  ): Promise<QuestionResponse[]> {
    return Promise.all(
      questions.map((question) => this.appendPresignedUrl(question, language)),
    );
  }

  /**
   * Gắn danh sách bộ đề đang tham chiếu câu hỏi để FE lọc/sắp xếp theo mức độ sử dụng.
   */
  private async appendExamUsage(
    questions: QuestionResponse[],
  ): Promise<QuestionResponse[]> {
    if (!questions.length) return questions;

    const questionIds = questions
      .map((question) => String(question.id || question._id || '').trim())
      .filter((questionId) => Types.ObjectId.isValid(questionId));
    if (!questionIds.length) {
      return questions.map((question) => ({ ...question, usedInExams: [] }));
    }

    const objectIds = questionIds.map(
      (questionId) => new Types.ObjectId(questionId),
    );
    const usageRows = await this.examModel
      .aggregate([
        { $match: { 'questions.questionId': { $in: objectIds } } },
        { $unwind: '$questions' },
        { $match: { 'questions.questionId': { $in: objectIds } } },
        {
          $group: {
            _id: '$questions.questionId',
            exams: {
              $push: {
                id: '$_id',
                name: '$name',
                category: '$category',
                status: '$status',
              },
            },
          },
        },
      ])
      .exec();

    const usageByQuestionId = new Map(
      usageRows.map((row: any) => [
        String(row._id),
        (Array.isArray(row.exams) ? row.exams : []).map((exam: any) => ({
          id: String(exam.id || ''),
          name: exam.name || '',
          category: exam.category || '',
          status: exam.status || '',
        })),
      ]),
    );

    return questions.map((question) => {
      const questionId = String(question.id || question._id || '').trim();
      return {
        ...question,
        usedInExams: usageByQuestionId.get(questionId) || [],
      };
    });
  }

  private async getQuestionOrThrow(id: string): Promise<QuestionDocument> {
    this.assertValidObjectId(id);
    const question = await this.questionRepository.findById(id);
    if (!question) {
      throw new NotFoundException('Không tìm thấy câu hỏi.');
    }
    return question;
  }

  private assertValidObjectId(id: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Không tìm thấy câu hỏi.');
    }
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

  /**
   * Bóc marker chú thích khi trả response để FE nhận text sạch và annotations chuẩn.
   */
  private mapQuestionForResponse(
    data: any,
    language?: string,
  ): QuestionResponse {
    const renderLanguage = this.normalizeQuestionLanguage(language);
    const translation = this.resolveTranslation(data, renderLanguage);
    const contentDecoded = decodeTextWithAnnotationMarkup(
      translation?.content ?? data?.content ?? '',
    );
    const explanationDecoded = decodeTextWithAnnotationMarkup(
      translation?.explanation ?? data?.explanation ?? '',
    );
    const renderOptions = this.resolveResponseOptions(data, translation);
    const optionEntries = renderOptions.map(
      (option: any, optionIndex: number) => {
        const decodedOption = decodeTextWithAnnotationMarkup(
          option?.text || '',
        );
        return {
          option: {
            ...option,
            text: decodedOption.text,
          },
          annotations: decodedOption.annotations.map((annotation) => ({
            ...annotation,
            field: QuestionAnnotationField.OPTION,
            optionIndex,
          })),
        };
      },
    );

    const markerAnnotations = [
      ...contentDecoded.annotations.map((annotation) => ({
        ...annotation,
        field: QuestionAnnotationField.CONTENT,
      })),
      ...explanationDecoded.annotations.map((annotation) => ({
        ...annotation,
        field: QuestionAnnotationField.EXPLANATION,
      })),
      ...optionEntries.flatMap((entry) => entry.annotations),
    ];

    return {
      ...data,
      id: data?.id || data?._id?.toString?.(),
      translations: this.objectFromTranslations(data?.translations), // Chuyển đổi translations từ Map sang plain object
      content: contentDecoded.text,
      explanation: explanationDecoded.text,
      status: data?.status || QuestionStatus.ACTIVE,
      language: translation?.language || renderLanguage,
      requestedLanguage: renderLanguage,
      availableLanguages: this.getAvailableLanguages(data?.translations),
      audioKey: translation?.audioKey ?? data?.audioKey,
      options: optionEntries.map((entry) => entry.option),
      annotations: this.mergeResponseAnnotations(
        translation?.annotations ?? data?.annotations,
        markerAnnotations,
      ),
    };
  }

  private normalizeQuestionLanguage(language?: string): QuestionLanguage {
    const normalized = String(language || DEFAULT_QUESTION_LANGUAGE)
      .trim()
      .toLowerCase();
    if (SUPPORTED_QUESTION_LANGUAGES.includes(normalized as QuestionLanguage)) {
      return normalized as QuestionLanguage;
    }
    return DEFAULT_QUESTION_LANGUAGE;
  }

  private resolveTranslation(data: any, language: QuestionLanguage) {
    const translations = this.objectFromTranslations(data?.translations);
    const fallbackLanguage = this.resolveAvailableFallbackLanguage(
      translations,
      language,
    );
    const translation = fallbackLanguage ? translations[fallbackLanguage] : null;
    if (!translation) return null;

    return {
      ...translation,
      language: fallbackLanguage,
    };
  }

  private resolveAvailableFallbackLanguage(
    translations: Record<string, any>,
    requestedLanguage: QuestionLanguage,
  ): QuestionLanguage | null {
    const fallbackOrder = [
      requestedLanguage,
      DEFAULT_QUESTION_LANGUAGE,
      ...SUPPORTED_QUESTION_LANGUAGES,
    ];

    for (const language of fallbackOrder) {
      if (translations[language]) return language as QuestionLanguage;
    }
    return null;
  }

  private resolveResponseOptions(data: any, translation: any): any[] {
    const legacyOptions = Array.isArray(data?.options) ? data.options : [];
    if (!Array.isArray(translation?.answers) || !translation.answers.length) {
      return legacyOptions;
    }

    const legacyByKey = new Map<string, any>(
      legacyOptions.map((option: any) => [String(option?.key || ''), option]),
    );

    return translation.answers.map((answer: any) => {
      const answerId = String(answer?.id || answer?.key || '')
        .trim()
        .toUpperCase();
      const correctAnswerId = String(data?.correctAnswerId || '')
        .trim()
        .toUpperCase();
      const legacy: any = legacyByKey.get(answerId) || {};
      return {
        ...legacy,
        key: answerId,
        id: answerId,
        text: answer?.text || '',
        isCorrect: Boolean(correctAnswerId && answerId === correctAnswerId),
        audioKey: answer?.audioKey || legacy.audioKey || '',
      };
    });
  }

  private toComparableOptions(data: any, translation: any): any[] {
    if (Array.isArray(data?.options) && data.options.length) {
      return data.options;
    }

    const correctAnswerId = String(data?.correctAnswerId || '')
      .trim()
      .toUpperCase();
    return (Array.isArray(translation?.answers) ? translation.answers : []).map(
      (answer: any) => {
        const key = String(answer?.id || answer?.key || '')
          .trim()
          .toUpperCase();
        return {
          id: key,
          key,
          text: answer?.text || '',
          audioKey: answer?.audioKey || '',
          isCorrect: Boolean(correctAnswerId && key === correctAnswerId),
        };
      },
    );
  }

  private objectFromTranslations(input: unknown): Record<string, any> {
    if (!input) return {};
    if (input instanceof Map) {
      return Object.fromEntries(input.entries());
    }
    if (typeof input === 'object') {
      return input as Record<string, any>;
    }
    return {};
  }

  private getAvailableLanguages(input: unknown): QuestionLanguage[] {
    const translations = this.objectFromTranslations(input);
    return SUPPORTED_QUESTION_LANGUAGES.filter(
      (language): language is QuestionLanguage =>
        Boolean(translations[language as QuestionLanguage]),
    );
  }

  private mergeResponseAnnotations(
    storedAnnotations: unknown,
    markerAnnotations: any[],
  ) {
    const result = new Map<string, any>();
    const pushAnnotation = (annotation: any) => {
      const field = annotation?.field || QuestionAnnotationField.CONTENT;
      const optionIndex =
        field === QuestionAnnotationField.OPTION
          ? Number(annotation?.optionIndex)
          : null;
      const startIndex = Number(annotation?.startIndex);
      const endIndex = Number(annotation?.endIndex);
      if (!Number.isInteger(startIndex) || !Number.isInteger(endIndex)) return;
      if (startIndex < 0 || endIndex <= startIndex) return;

      const key = `${field}:${optionIndex ?? -1}:${startIndex}:${endIndex}`;
      if (result.has(key)) return;
      result.set(key, {
        term: annotation?.term || '',
        dictionaryId: annotation?.dictionaryId || '',
        startIndex,
        endIndex,
        field,
        ...(field === QuestionAnnotationField.OPTION ? { optionIndex } : {}),
      });
    };

    for (const annotation of Array.isArray(storedAnnotations)
      ? storedAnnotations
      : []) {
      pushAnnotation(annotation);
    }
    for (const annotation of markerAnnotations) {
      pushAnnotation(annotation);
    }

    return Array.from(result.values()).sort((a, b) => {
      if (a.field !== b.field) return String(a.field).localeCompare(b.field);
      if ((a.optionIndex ?? -1) !== (b.optionIndex ?? -1)) {
        return (a.optionIndex ?? -1) - (b.optionIndex ?? -1);
      }
      if (a.startIndex !== b.startIndex) return a.startIndex - b.startIndex;
      return a.endIndex - b.endIndex;
    });
  }
}
