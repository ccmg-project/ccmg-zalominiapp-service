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
   * Chuẩn hóa payload theo cấu trúc đa ngôn ngữ (chỉ đọc trường translations).
   * Gỡ bỏ hoàn toàn logic fallback và cấu trúc cũ (root content, options, v.v.).
   */
  normalizeForSave(
    payload: Record<string, any>,
    options: NormalizeQuestionPayloadOptions = {},
  ): Partial<Question> {
    const source = payload || {};
    const fallback = options.fallback || {};

    const category = this.normalizeCategory(
      options.category ?? source.category,
    );

    // Lấy đáp án đúng
    const correctAnswerId = sanitizeId(
      source.correctAnswerId ?? fallback.correctAnswerId,
    ).toUpperCase();

    // Chuẩn hóa translations
    const translationsInput = source.translations ?? fallback.translations;
    const normalizedTranslations = this.normalizeTranslations(
      translationsInput,
      correctAnswerId,
    );

    // Bắt buộc phải có bản dịch tiếng Việt nếu requireFullPayload
    const viTranslation = normalizedTranslations[QuestionLanguage.VI];
    if (options.requireFullPayload && !viTranslation) {
      throw new BadRequestException('Bản dịch tiếng Việt là bắt buộc.');
    }

    if (viTranslation && options.requireFullPayload && !correctAnswerId) {
      throw new BadRequestException('Cần xác định chính xác một đáp án đúng.');
    }

    const topicNumber = this.normalizeTopicNumber(
      source.topicNumber ?? fallback.topicNumber,
      category,
      options.requireFullPayload,
    );
    const status = this.normalizeStatus(source.status ?? fallback.status);

    const normalizedPayload: Partial<Question> = {
      correctAnswerId,
      category,
      topicNumber,
      status,
      isLawUpdating: Boolean(source.isLawUpdating ?? fallback.isLawUpdating),
      isPriority: Boolean(source.isPriority ?? fallback.isPriority),
      youtubeUrl: sanitizeId(source.youtubeUrl ?? fallback.youtubeUrl),
      translations: normalizedTranslations as any,
    };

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

  normalizeCategory(value: unknown): ExamCategory {
    const normalized = sanitizeId(value).toUpperCase();
    if (normalized === ExamCategory.CO_SO) return ExamCategory.CO_SO;
    if (normalized === ExamCategory.CHUYEN_MON) return ExamCategory.CHUYEN_MON;
    throw new BadRequestException('Danh mục câu hỏi không hợp lệ.');
  }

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

  private normalizeTranslations(
    input: unknown,
    correctAnswerId: string,
  ): Record<string, any> {
    const translations = this.objectFromTranslations(input);
    const result: Record<string, any> = {};

    for (const language of SUPPORTED_QUESTION_LANGUAGES) {
      const translation = translations[language];
      if (!translation) continue;

      const normalized = this.normalizeTranslation(translation, language);
      if (normalized) result[language] = normalized;
    }

    this.validateTranslationAnswers(result, correctAnswerId);
    return result;
  }

  private validateTranslationAnswers(
    translations: Record<string, any>,
    correctAnswerId: string,
  ): void {
    if (!correctAnswerId) return;

    for (const [language, translation] of Object.entries(translations)) {
      const answerIds = (translation?.answers || []).map((answer: any) =>
        sanitizeId(answer?.id).toUpperCase(),
      );
      if (answerIds.length > 0 && !answerIds.includes(correctAnswerId)) {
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

  private normalizeTranslation(input: any, language: string) {
    if (!input || typeof input !== 'object') return null;

    const content = this.normalizeContent(input.content);
    const answers = this.normalizeTranslationAnswers(input.answers);
    const explanation = this.normalizeOptionalText(input.explanation);

    // Bỏ qua nếu là object rỗng
    if (!content && answers.length === 0 && !explanation) return null;

    // Validate logic mới
    if (content.length < 5) {
      throw new BadRequestException(
        `Nội dung câu hỏi ở bản dịch ${language} quá ngắn, tối thiểu 5 ký tự.`,
      );
    }

    if (answers.length < 2) {
      throw new BadRequestException(
        `Bản dịch ${language} phải có ít nhất 2 lựa chọn.`,
      );
    }
    if (answers.length > 10) {
      throw new BadRequestException(
        `Bản dịch ${language} không được có quá 10 lựa chọn.`,
      );
    }

    const keys = answers.map((answer) => answer.id);
    if (new Set(keys).size !== keys.length) {
      throw new BadRequestException(
        `Mỗi lựa chọn ở bản dịch ${language} phải có mã đáp án duy nhất.`,
      );
    }

    const annotations = this.normalizeAnnotations(input.annotations, {
      content,
      explanation,
      options: answers.map((a) => a.text),
    });

    return {
      content,
      answers,
      explanation,
      audioKey: this.normalizeAudioKey(input.audioKey),
      annotations,
    };
  }

  private normalizeTranslationAnswers(input: unknown): any[] {
    const answers = Array.isArray(input) ? input : [];
    return answers
      .map((answer, index) => ({
        id: sanitizeId(
          answer?.id ?? answer?.key ?? this.letterFromIndex(index),
        ).toUpperCase(),
        text: normalizeQuestionContent(answer?.text),
        audioKey: this.normalizeAudioKey(answer?.audioKey),
      }))
      .filter((answer) => answer.id && answer.text);
  }

  collectAudioKeys(question: any): Set<string> {
    const keys = new Set<string>();
    const pushKey = (value: unknown) => {
      const key = this.normalizeAudioKey(value);
      if (key) keys.add(key);
    };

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

  buildOptionCompareKey(options: Array<Record<string, unknown>> = []): string {
    return options
      .map((option) =>
        [
          sanitizeId(option.id ?? option.key).toUpperCase(),
          this.normalizeDuplicateText(option.text),
        ].join(':'),
      )
      .sort()
      .join('|');
  }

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

  hasDuplicateKeyChanged(
    before: Partial<Question>,
    after: Partial<Question>,
  ): boolean {
    const buildKey = (q: Partial<Question>) => {
      const t = this.objectFromTranslations(q.translations);
      const vi = t[QuestionLanguage.VI] || t['vi'];
      if (!vi) return '';
      return [
        q.category || '',
        String(q.correctAnswerId || '').toUpperCase(),
        this.normalizeDuplicateText(vi.content),
        this.buildOptionCompareKey(vi.answers),
      ].join('|');
    };
    return buildKey(before) !== buildKey(after);
  }

  private buildComparableQuestion(question: Partial<Question>) {
    // So sánh toàn bộ các bản dịch
    const translations = this.objectFromTranslations(question.translations);
    const comparableTranslations: Record<string, any> = {};

    for (const [lang, translation] of Object.entries(translations)) {
      const t = translation as any;
      comparableTranslations[lang] = {
        content: t?.content || '',
        answers: (t?.answers || []).map((answer: any) => ({
          id: answer.id || '',
          text: answer.text || '',
          audioKey: this.normalizeAudioKey(answer.audioKey),
        })),
        explanation: t?.explanation || '',
        audioKey: this.normalizeAudioKey(t?.audioKey),
        annotations: t?.annotations || [],
      };
    }

    return {
      category: question.category,
      topicNumber: question.topicNumber ?? null,
      correctAnswerId: question.correctAnswerId,
      status: question.status || QuestionStatus.ACTIVE,
      isLawUpdating: Boolean(question.isLawUpdating),
      isPriority: Boolean(question.isPriority),
      youtubeUrl: sanitizeId(question.youtubeUrl),
      translations: comparableTranslations,
    };
  }

  private letterFromIndex(index: number): string {
    return String.fromCharCode(65 + index);
  }
}
