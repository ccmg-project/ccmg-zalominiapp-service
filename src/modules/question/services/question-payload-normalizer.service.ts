import { BadRequestException, Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import {
  capitalizeFirstCharacter,
  normalizeQuestionContent,
  sanitizeId,
} from '../../../common/utils/text-sanitizer.util';
import {
  AnnotationField,
  StoredAnnotation,
  buildStoredQuestionPayloadWithMarkup,
  normalizeAnnotationField,
} from '../../../common/utils/question-annotation-storage.util';
import { ExamCategory } from '../../exams/schemas/exam.schema';
import {
  Question,
  QuestionAnnotationField,
  QuestionLanguage,
  QuestionStatus,
} from '../schemas/question.schema';

interface NormalizeQuestionPayloadOptions {
  category?: ExamCategory;
  fallback?: Partial<Question>;
  requireFullPayload?: boolean;
  requireBusinessChanges?: boolean;
  editorInfo?: {
    id?: string;
    username?: string;
    displayName?: string;
  } | null;
}

const QUESTION_TOPIC_RULES_BY_CATEGORY: Record<
  ExamCategory,
  { min: number; max: number; label: string }
> = {
  [ExamCategory.CO_SO]: { min: 1, max: 12, label: 'Cơ sở' },
  [ExamCategory.CHUYEN_MON]: { min: 13, max: 14, label: 'Chuyên môn' },
};

const SUPPORTED_QUESTION_LANGUAGES = Object.values(QuestionLanguage);

@Injectable()
export class QuestionPayloadNormalizerService {
  /**
   * Chuẩn hóa payload trước khi ghi DB, dùng chung cho create/update để tránh lệch rule.
   */
  normalizeForSave(
    payload: Record<string, any>,
    options: NormalizeQuestionPayloadOptions = {},
  ): Partial<Question> {
    const source = payload || {};
    const fallback = options.fallback || {};
    const sourceVi = this.objectFromTranslations(source.translations)[
      QuestionLanguage.VI
    ];
    const fallbackVi = this.objectFromTranslations(fallback.translations)[
      QuestionLanguage.VI
    ];
    const category = this.normalizeCategory(
      options.category ?? source.category,
    );
    const content = this.normalizeContent(
      source.content ??
        sourceVi?.content ??
        fallback.content ??
        fallbackVi?.content,
    );
    const explanation = this.normalizeOptionalText(
      source.explanation ??
        sourceVi?.explanation ??
        fallback.explanation ??
        fallbackVi?.explanation,
    );
    const optionsInput =
      source.options ??
      this.toLegacyOptions(
        sourceVi?.answers,
        source.correctAnswerId ?? fallback.correctAnswerId,
      ) ??
      fallback.options ??
      this.toLegacyOptions(fallbackVi?.answers, fallback.correctAnswerId);
    const normalizedOptions = this.normalizeOptions(optionsInput);
    const topicNumber = this.normalizeTopicNumber(
      source.topicNumber ?? fallback.topicNumber,
      category,
      options.requireFullPayload,
    );
    const status = this.normalizeStatus(source.status ?? fallback.status);
    const manualAnnotations = this.normalizeAnnotations(
      source.annotations ?? fallback.annotations,
      {
        content,
        explanation,
        options: normalizedOptions.map((item) => item.text),
      },
    );

    if (options.requireFullPayload && !content) {
      throw new BadRequestException('Nội dung câu hỏi không được để trống.');
    }
    if (options.requireFullPayload && normalizedOptions.length < 2) {
      throw new BadRequestException('Câu hỏi phải có ít nhất 2 lựa chọn.');
    }

    this.validateContent(content);
    this.validateOptions(normalizedOptions);
    this.validateYoutubeUrl(source.youtubeUrl ?? fallback.youtubeUrl ?? '');

    const storedPayload = buildStoredQuestionPayloadWithMarkup({
      content,
      explanation,
      options: normalizedOptions,
      annotations: manualAnnotations,
    });
    const audioKey = this.normalizeAudioKey(
      source.audioKey ??
        sourceVi?.audioKey ??
        fallback.audioKey ??
        fallbackVi?.audioKey,
    );
    const correctAnswerId = this.resolveCorrectAnswerId(
      source.correctAnswerId ?? fallback.correctAnswerId,
      normalizedOptions,
    );
    const normalizedPayload: Partial<Question> = {
      correctAnswerId,
      content: String(storedPayload.content || ''),
      options: storedPayload.options as any[],
      category,
      topicNumber,
      status,
      explanation: String(storedPayload.explanation || ''),
      isLawUpdating: Boolean(source.isLawUpdating ?? fallback.isLawUpdating),
      isPriority: Boolean(source.isPriority ?? fallback.isPriority),
      youtubeUrl: sanitizeId(source.youtubeUrl ?? fallback.youtubeUrl),
      audioKey,
      annotations: manualAnnotations as any[],
    };
    normalizedPayload.translations = this.normalizeTranslations(
      source.translations ?? fallback.translations,
      {
        content: String(normalizedPayload.content || ''),
        explanation: normalizedPayload.explanation || '',
        options: normalizedPayload.options as any[],
        audioKey,
        annotations: manualAnnotations,
      },
      correctAnswerId,
    ) as any;

    const editorInfo = options.editorInfo || source.lastEditedBy || null;
    if (editorInfo) {
      normalizedPayload.lastEditedBy = this.normalizeEditorInfo(editorInfo);
    }

    if (
      options.requireBusinessChanges &&
      !this.hasBusinessChanges(fallback, normalizedPayload)
    ) {
      throw new BadRequestException(
        'Không phát hiện thay đổi nội dung câu hỏi. Vui lòng chỉnh sửa trước khi lưu.',
      );
    }

    return normalizedPayload;
  }

  /**
   * Kiểm tra chuyên đề có nằm trong dải cho phép của từng danh mục hay không.
   */
  assertTopicAllowedForCategory(
    category: ExamCategory,
    topicNumber: number | null | undefined,
  ): void {
    if (topicNumber === null || topicNumber === undefined) return;

    const rule = QUESTION_TOPIC_RULES_BY_CATEGORY[category];
    if (!rule || topicNumber < rule.min || topicNumber > rule.max) {
      throw new BadRequestException(
        `Chuyên đề không phù hợp. Danh mục ${rule?.label ?? category} chỉ nhận chuyên đề từ ${rule?.min ?? 1} đến ${rule?.max ?? 14}.`,
      );
    }
  }

  /**
   * Chuẩn hóa category từ route/body để chỉ chấp nhận enum hiện có của BE chủ.
   */
  normalizeCategory(value: unknown): ExamCategory {
    const normalized = sanitizeId(value).toUpperCase();
    if (normalized === ExamCategory.CO_SO) return ExamCategory.CO_SO;
    if (normalized === ExamCategory.CHUYEN_MON) return ExamCategory.CHUYEN_MON;
    throw new BadRequestException('Danh mục câu hỏi không hợp lệ.');
  }

  /**
   * Chuẩn hóa key audio từ URL/key để DB chỉ lưu object key, thuận tiện đổi CDN.
   */
  normalizeAudioKey(value: unknown): string {
    const rawValue = sanitizeId(value).replace(/^\/+/, '');
    if (!rawValue) return '';

    if (/^https?:\/\//i.test(rawValue)) {
      try {
        const parsedUrl = new URL(rawValue);
        return sanitizeId(parsedUrl.pathname).replace(/^\/+/, '');
      } catch {
        return '';
      }
    }

    return rawValue;
  }

  private resolveCorrectAnswerId(
    input: unknown,
    options: Array<Record<string, any>>,
  ): string {
    const optionKeys = options.map((option) =>
      sanitizeId(option.key).toUpperCase(),
    );
    const requestedId = sanitizeId(input).toUpperCase();
    if (requestedId) {
      if (!optionKeys.includes(requestedId)) {
        throw new BadRequestException(
          'Đáp án đúng không khớp với danh sách lựa chọn.',
        );
      }
      return requestedId;
    }

    const correctOptions = options.filter((option) => option.isCorrect);
    if (correctOptions.length !== 1) {
      throw new BadRequestException('Cần xác định chính xác một đáp án đúng.');
    }
    return sanitizeId(correctOptions[0].key).toUpperCase();
  }

  private normalizeTranslations(
    input: unknown,
    viFallback: {
      content: string;
      explanation: string;
      options: Array<Record<string, any>>;
      audioKey: string;
      annotations: StoredAnnotation[];
    },
    correctAnswerId: string,
  ): Record<string, any> {
    const translations = this.objectFromTranslations(input);
    const result: Record<string, any> = {};

    for (const language of SUPPORTED_QUESTION_LANGUAGES) {
      const translation = translations[language];
      if (!translation) continue;

      const normalized = this.normalizeTranslation(translation);
      if (normalized) result[language] = normalized;
    }

    result[QuestionLanguage.VI] = {
      ...result[QuestionLanguage.VI],
      content: result[QuestionLanguage.VI]?.content || viFallback.content,
      answers:
        result[QuestionLanguage.VI]?.answers?.length > 0
          ? result[QuestionLanguage.VI].answers
          : viFallback.options.map((option) => ({
              id: sanitizeId(option.key).toUpperCase(),
              text: String(option.text || ''),
              audioKey: this.normalizeAudioKey(option.audioKey),
            })),
      explanation:
        result[QuestionLanguage.VI]?.explanation ?? viFallback.explanation,
      audioKey: result[QuestionLanguage.VI]?.audioKey || viFallback.audioKey,
      annotations:
        result[QuestionLanguage.VI]?.annotations || viFallback.annotations,
    };

    this.validateTranslationAnswers(result, correctAnswerId);

    return result;
  }

  private validateTranslationAnswers(
    translations: Record<string, any>,
    correctAnswerId: string,
  ): void {
    for (const [language, translation] of Object.entries(translations)) {
      const answerIds = (translation?.answers || []).map((answer: any) =>
        sanitizeId(answer?.id).toUpperCase(),
      );
      if (!answerIds.includes(correctAnswerId)) {
        throw new BadRequestException(
          `Bản dịch ${language} không chứa đáp án đúng ${correctAnswerId}.`,
        );
      }
    }
  }

  private objectFromTranslations(input: unknown): Record<string, any> {
    if (!input) return {};
    if (input instanceof Map) return Object.fromEntries(input.entries());
    if (typeof input === 'object') return input as Record<string, any>;
    return {};
  }

  private toLegacyOptions(
    answers: unknown,
    correctAnswerId: unknown,
  ): any[] | undefined {
    if (!Array.isArray(answers) || answers.length === 0) return undefined;
    const normalizedCorrectAnswerId = sanitizeId(correctAnswerId).toUpperCase();

    return answers.map((answer: any, index) => {
      const key = sanitizeId(
        answer?.id ?? answer?.key ?? this.letterFromIndex(index),
      ).toUpperCase();
      return {
        key,
        text: answer?.text,
        audioKey: answer?.audioKey,
        isCorrect: Boolean(
          normalizedCorrectAnswerId && key === normalizedCorrectAnswerId,
        ),
      };
    });
  }

  private normalizeTranslation(input: any) {
    if (!input || typeof input !== 'object') return null;

    const content = normalizeQuestionContent(input.content);
    const answers = this.normalizeTranslationAnswers(input.answers);
    const explanation =
      input.explanation == null
        ? ''
        : String(input.explanation).normalize('NFC').trim();

    if (!content && answers.length === 0 && !explanation) return null;

    return {
      content,
      answers,
      explanation,
      audioKey: this.normalizeAudioKey(input.audioKey),
      annotations: this.normalizeTranslationAnnotations(input.annotations),
    };
  }

  private normalizeTranslationAnswers(input: unknown): any[] {
    const answers = Array.isArray(input) ? input : [];
    return answers
      .map((answer) => ({
        id: sanitizeId(answer?.id ?? answer?.key).toUpperCase(),
        text: normalizeQuestionContent(answer?.text),
        audioKey: this.normalizeAudioKey(answer?.audioKey),
      }))
      .filter((answer) => answer.id && answer.text);
  }

  private normalizeTranslationAnnotations(input: unknown): any[] {
    return Array.isArray(input) ? input : [];
  }

  /**
   * Lấy toàn bộ audio key đang được câu hỏi tham chiếu để cleanup S3 khi update/delete.
   */
  collectAudioKeys(question: any): Set<string> {
    const keys = new Set<string>();
    const pushKey = (value: unknown) => {
      const key = this.normalizeAudioKey(value);
      if (key) keys.add(key);
    };

    pushKey(question?.audioKey);
    for (const option of Array.isArray(question?.options)
      ? question.options
      : []) {
      pushKey(option?.audioKey);
    }
    const translations = this.objectFromTranslations(question?.translations);
    for (const translation of Object.values(translations)) {
      pushKey((translation as any)?.audioKey);
      for (const answer of Array.isArray((translation as any)?.answers)
        ? (translation as any).answers
        : []) {
        pushKey(answer?.audioKey);
      }
    }

    return keys;
  }

  /**
   * So sánh option theo nội dung/key/đáp án đúng để phân loại trùng chính xác.
   */
  buildOptionCompareKey(options: Array<Record<string, unknown>> = []): string {
    return this.normalizeOptions(options)
      .map((option) =>
        [
          option.key,
          this.normalizeDuplicateText(option.text),
          option.isCorrect ? '1' : '0',
        ].join(':'),
      )
      .sort()
      .join('|');
  }

  /**
   * Chuẩn hóa text để so trùng, bỏ khác biệt dấu câu và khoảng trắng.
   */
  normalizeDuplicateText(value: unknown): string {
    return normalizeQuestionContent(value)
      .toLowerCase()
      .replace(/[\p{P}\p{S}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private normalizeContent(value: unknown): string {
    return capitalizeFirstCharacter(normalizeQuestionContent(value));
  }

  private normalizeOptionalText(value: unknown): string {
    return value == null ? '' : String(value).normalize('NFC').trim();
  }

  private validateContent(content: string): void {
    if (!content || content.length < 5) {
      throw new BadRequestException(
        'Nội dung câu hỏi quá ngắn, tối thiểu 5 ký tự.',
      );
    }
  }

  private normalizeOptions(input: unknown): any[] {
    const options = Array.isArray(input) ? input : [];

    return options.map((rawOption, index) => {
      const option = rawOption as Record<string, any>;
      const key = sanitizeId(
        option?.key || option?.label || this.letterFromIndex(index),
      ).toUpperCase();
      const optionId = sanitizeId(
        option?._id || option?.id || option?.optionId,
      );
      const normalizedOption: Record<string, unknown> = {
        key,
        text: normalizeQuestionContent(option?.text),
        isCorrect: Boolean(option?.isCorrect),
        audioKey: this.normalizeAudioKey(option?.audioKey),
      };

      if (Types.ObjectId.isValid(optionId)) {
        normalizedOption._id = new Types.ObjectId(optionId);
      }

      return normalizedOption;
    });
  }

  private validateOptions(options: any[]): void {
    if (!Array.isArray(options) || options.length < 2) {
      throw new BadRequestException('Câu hỏi phải có ít nhất 2 lựa chọn.');
    }
    if (options.length > 10) {
      throw new BadRequestException('Câu hỏi không được có quá 10 lựa chọn.');
    }
    if (options.some((option) => !option.text)) {
      throw new BadRequestException('Nội dung lựa chọn không được để trống.');
    }

    const keys = options.map((option) => option.key);
    if (new Set(keys).size !== keys.length) {
      throw new BadRequestException('Mỗi lựa chọn phải có mã đáp án duy nhất.');
    }

    const correctCount = options.filter((option) => option.isCorrect).length;
    if (correctCount !== 1) {
      throw new BadRequestException('Cần xác định chính xác một đáp án đúng.');
    }
  }

  private normalizeTopicNumber(
    value: unknown,
    category: ExamCategory,
    required = false,
  ): number | null {
    if (value === null || value === undefined || value === '') {
      if (required) {
        throw new BadRequestException('Vui lòng chọn chuyên đề cho câu hỏi.');
      }
      return null;
    }

    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 14) {
      throw new BadRequestException('Chuyên đề phải là số nguyên từ 1 đến 14.');
    }

    this.assertTopicAllowedForCategory(category, parsed);
    return parsed;
  }

  private normalizeStatus(value: unknown): QuestionStatus {
    const status = sanitizeId(value) || QuestionStatus.ACTIVE;
    if (!Object.values(QuestionStatus).includes(status as QuestionStatus)) {
      throw new BadRequestException(
        'Trạng thái câu hỏi chỉ nhận active, inactive hoặc outDate.',
      );
    }
    return status as QuestionStatus;
  }

  private normalizeAnnotations(
    annotations: unknown,
    sources: { content: string; explanation: string; options: string[] },
  ): StoredAnnotation[] {
    const normalized: StoredAnnotation[] = [];

    for (const item of Array.isArray(annotations) ? annotations : []) {
      const field = normalizeAnnotationField(item?.field);
      const optionIndex =
        field === AnnotationField.OPTION
          ? this.normalizeOptionIndex(item?.optionIndex)
          : null;
      if (field === AnnotationField.OPTION && optionIndex === null) continue;

      const source = this.getAnnotationSource(sources, field, optionIndex);
      const startIndex = Number(item?.startIndex);
      const endIndex = Number(item?.endIndex);
      if (!this.isValidRange(source, startIndex, endIndex)) continue;
      if (
        this.isOverlappingRange(
          normalized,
          field,
          optionIndex,
          startIndex,
          endIndex,
        )
      ) {
        continue;
      }

      normalized.push({
        term: source.slice(startIndex, endIndex).trim(),
        dictionaryId: sanitizeId(item?.dictionaryId),
        startIndex,
        endIndex,
        field: field as unknown as QuestionAnnotationField,
        ...(field === AnnotationField.OPTION ? { optionIndex } : {}),
      });
    }

    return normalized.sort((a, b) => this.compareAnnotationPosition(a, b));
  }

  private normalizeOptionIndex(value: unknown): number | null {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
  }

  private getAnnotationSource(
    sources: { content: string; explanation: string; options: string[] },
    field: AnnotationField,
    optionIndex: number | null,
  ): string {
    if (field === AnnotationField.EXPLANATION) return sources.explanation;
    if (field === AnnotationField.OPTION) {
      return optionIndex === null ? '' : sources.options[optionIndex] || '';
    }
    return sources.content;
  }

  private isValidRange(
    source: string,
    startIndex: number,
    endIndex: number,
  ): boolean {
    return (
      Number.isInteger(startIndex) &&
      Number.isInteger(endIndex) &&
      startIndex >= 0 &&
      endIndex > startIndex &&
      endIndex <= source.length
    );
  }

  private isOverlappingRange(
    annotations: StoredAnnotation[],
    field: AnnotationField,
    optionIndex: number | null,
    startIndex: number,
    endIndex: number,
  ): boolean {
    return annotations.some((item) => {
      if (normalizeAnnotationField(item.field) !== field) return false;
      if ((item.optionIndex ?? null) !== (optionIndex ?? null)) return false;
      return startIndex < item.endIndex && endIndex > item.startIndex;
    });
  }

  private compareAnnotationPosition(
    a: StoredAnnotation,
    b: StoredAnnotation,
  ): number {
    const fieldOrder = {
      [AnnotationField.CONTENT]: 0,
      [AnnotationField.OPTION]: 1,
      [AnnotationField.EXPLANATION]: 2,
    };
    const fieldA = normalizeAnnotationField(a.field);
    const fieldB = normalizeAnnotationField(b.field);
    if (fieldOrder[fieldA] !== fieldOrder[fieldB]) {
      return fieldOrder[fieldA] - fieldOrder[fieldB];
    }
    if ((a.optionIndex ?? -1) !== (b.optionIndex ?? -1)) {
      return (a.optionIndex ?? -1) - (b.optionIndex ?? -1);
    }
    if (a.startIndex !== b.startIndex) return a.startIndex - b.startIndex;
    return a.endIndex - b.endIndex;
  }

  private validateYoutubeUrl(value: unknown): void {
    const url = sanitizeId(value);
    if (!url) return;

    try {
      const parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        throw new Error('invalid_protocol');
      }
    } catch {
      throw new BadRequestException('Youtube URL không hợp lệ.');
    }
  }

  private normalizeEditorInfo(editorInfo: any) {
    return {
      id: sanitizeId(editorInfo?.id),
      username: sanitizeId(editorInfo?.username),
      displayName: sanitizeId(editorInfo?.displayName || editorInfo?.username),
    };
  }

  private hasBusinessChanges(
    before: Partial<Question>,
    after: Partial<Question>,
  ): boolean {
    const comparableBefore = this.buildComparableQuestion(before);
    const comparableAfter = this.buildComparableQuestion(after);
    return JSON.stringify(comparableBefore) !== JSON.stringify(comparableAfter);
  }

  private buildComparableQuestion(question: Partial<Question>) {
    return {
      category: question.category,
      topicNumber: question.topicNumber ?? null,
      content: question.content || '',
      options: (question.options || []).map((option: any) => ({
        key: option.key || '',
        text: option.text || '',
        isCorrect: Boolean(option.isCorrect),
        audioKey: this.normalizeAudioKey(option.audioKey),
      })),
      explanation: question.explanation || '',
      youtubeUrl: sanitizeId(question.youtubeUrl),
      audioKey: this.normalizeAudioKey(question.audioKey),
      status: question.status || QuestionStatus.ACTIVE,
      isLawUpdating: Boolean(question.isLawUpdating),
      isPriority: Boolean(question.isPriority),
      annotations: question.annotations || [],
    };
  }

  private letterFromIndex(index: number): string {
    return String.fromCharCode(65 + index);
  }
}
