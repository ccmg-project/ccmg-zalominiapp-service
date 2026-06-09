import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  decodeTextWithAnnotationMarkup,
  stripAnnotationMarkupByDictionaryId,
  countAnnotationMarkupByDictionaryId,
} from '../../../common/utils/annotation-markup.util';
import {
  AnnotationField,
  StoredAnnotation,
  buildStoredEssayPayloadWithMarkup,
  buildStoredQuestionPayloadWithMarkup,
  normalizeAnnotationField,
} from '../../../common/utils/question-annotation-storage.util';
import {
  escapeRegex,
  sanitizeId,
} from '../../../common/utils/text-sanitizer.util';
import { Essay, EssayDocument } from '../../essays/schemas/essay.schema';
import {
  Question,
  QuestionDocument,
} from '../../question/schemas/question.schema';
import { Dictionary, DictionaryDocument } from '../schemas/dictionary.schema';

interface DictionaryAnnotationItem {
  dictionaryId: string;
  term: string;
  enabled: boolean;
}

export interface AnnotationSyncSummary {
  dictionaryCount: number;
  scannedQuestions: number;
  scannedEssays: number;
  updatedQuestions: number;
  updatedEssays: number;
  addedAnnotations: number;
  removedAnnotations: number;
}

export interface CleanupSummary {
  dictionaryId: string;
  questions: {
    matched: number;
    updated: number;
    removedAnnotations: number;
    removedMarkers: number;
  };
  essays: {
    matched: number;
    updated: number;
    removedAnnotations: number;
    removedMarkers: number;
  };
}

const FIELD_ORDER = {
  [AnnotationField.CONTENT]: 0,
  [AnnotationField.OPTION]: 1,
  [AnnotationField.EXPLANATION]: 2,
};

const DEFAULT_BATCH_SIZE = 200;
const EVENT_LOOP_YIELD_INTERVAL = 50;

@Injectable()
export class DictionaryAnnotationService {
  constructor(
    @InjectModel(Question.name)
    private readonly questionModel: Model<QuestionDocument>,
    @InjectModel(Essay.name)
    private readonly essayModel: Model<EssayDocument>,
    @InjectModel(Dictionary.name)
    private readonly dictionaryModel: Model<DictionaryDocument>,
  ) {}

  /**
   * Tạo danh sách annotation tự động cho một payload câu hỏi trước khi lưu DB.
   */
  async buildQuestionAutoAnnotations(payload: {
    content?: string;
    explanation?: string;
    options?: Array<Record<string, unknown>>;
    annotations?: StoredAnnotation[];
  }): Promise<StoredAnnotation[]> {
    const dictionaries = this.normalizeDictionaryItems(
      (
        await this.dictionaryModel.find({ autoAnnotateEnabled: true }).exec()
      ).map((dictionary) => ({
        dictionaryId: String(dictionary._id),
        term: dictionary.term,
        enabled: dictionary.autoAnnotateEnabled,
      })),
    );
    if (dictionaries.length === 0) {
      return Array.isArray(payload.annotations) ? payload.annotations : [];
    }

    const decoded = this.extractQuestionSources(payload);
    const affectedDictionaryIds = new Set(
      dictionaries.map((item) => item.dictionaryId),
    );
    const mergedAnnotations = this.mergeAllAnnotations(
      payload.annotations,
      decoded,
    );
    const manualAnnotations = mergedAnnotations.filter(
      (item) => !affectedDictionaryIds.has(sanitizeId(item.dictionaryId)),
    );
    const { nextAnnotations } = this.addAutoAnnotations({
      annotations: manualAnnotations,
      sources: decoded.sources,
      dictionaries,
    });

    return nextAnnotations;
  }

  /**
   * Đồng bộ auto annotate cho một thuật ngữ, dùng chung pipeline với xử lý theo lô.
   */
  async syncOne(input: {
    dictionaryId: string;
    term: string;
    enabled: boolean;
  }): Promise<AnnotationSyncSummary> {
    return this.syncBulk({
      dictionaries: [
        {
          dictionaryId: sanitizeId(input.dictionaryId),
          term: String(input.term || '').trim(),
          enabled: Boolean(input.enabled),
        },
      ],
    });
  }

  /**
   * Đồng bộ auto annotate cho nhiều thuật ngữ trong một lần quét question/essay.
   */
  async syncBulk(input: {
    dictionaries: DictionaryAnnotationItem[];
    onProgress?: (progress: {
      stage: string;
      processed: number;
      total: number;
      percent: number;
      detail?: Record<string, unknown>;
    }) => Promise<void> | void;
  }): Promise<AnnotationSyncSummary> {
    const dictionaries = this.normalizeDictionaryItems(input.dictionaries);
    const affectedDictionaryIds = new Set(
      dictionaries.map((item) => item.dictionaryId),
    );
    const summary: AnnotationSyncSummary = {
      dictionaryCount: dictionaries.length,
      scannedQuestions: 0,
      scannedEssays: 0,
      updatedQuestions: 0,
      updatedEssays: 0,
      addedAnnotations: 0,
      removedAnnotations: 0,
    };

    if (dictionaries.length === 0) {
      return summary;
    }

    const [questionTotal, essayTotal] = await Promise.all([
      this.questionModel.countDocuments({}),
      this.essayModel.countDocuments({}),
    ]);
    const total = questionTotal + essayTotal;
    let processed = 0;

    const notifyProgress = async (
      stage: string,
      detail?: Record<string, unknown>,
    ) => {
      if (!input.onProgress) return;
      await input.onProgress({
        stage,
        processed,
        total,
        percent:
          total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0,
        detail,
      });
    };

    await notifyProgress('running', { dictionaryCount: dictionaries.length });

    await this.scanQuestions({
      dictionaries,
      affectedDictionaryIds,
      summary,
      onProcessed: async () => {
        processed += 1;
        if (processed % 10 === 0) {
          await notifyProgress('questions', {
            updatedQuestions: summary.updatedQuestions,
          });
        }
      },
    });

    await this.scanEssays({
      dictionaries,
      affectedDictionaryIds,
      summary,
      onProcessed: async () => {
        processed += 1;
        if (processed % 10 === 0) {
          await notifyProgress('essays', {
            updatedEssays: summary.updatedEssays,
          });
        }
      },
    });

    processed = total;
    await notifyProgress('completed', {
      updatedQuestions: summary.updatedQuestions,
      updatedEssays: summary.updatedEssays,
    });

    return summary;
  }

  /**
   * Gỡ toàn bộ annotation và marker liên quan tới dictionary khi tắt hoặc xóa thuật ngữ.
   */
  async cleanupByDictionaryId(dictionaryId: string): Promise<CleanupSummary> {
    const normalizedId = sanitizeId(dictionaryId);
    const summary: CleanupSummary = {
      dictionaryId: normalizedId,
      questions: {
        matched: 0,
        updated: 0,
        removedAnnotations: 0,
        removedMarkers: 0,
      },
      essays: {
        matched: 0,
        updated: 0,
        removedAnnotations: 0,
        removedMarkers: 0,
      },
    };
    if (!normalizedId) return summary;

    const markerRegex = this.createDictionaryMarkerRegex(normalizedId);
    const [questions, essays] = await Promise.all([
      this.questionModel
        .find(
          {
            $or: [
              { 'annotations.dictionaryId': normalizedId },
              { content: { $regex: markerRegex } },
              { explanation: { $regex: markerRegex } },
              { 'options.text': { $regex: markerRegex } },
            ],
          },
          '_id annotations content explanation options',
        )
        .lean(),
      this.essayModel
        .find(
          {
            $or: [
              { 'annotations.dictionaryId': normalizedId },
              { content: { $regex: markerRegex } },
            ],
          },
          '_id annotations content',
        )
        .lean(),
    ]);

    summary.questions.matched = questions.length;
    summary.essays.matched = essays.length;

    const questionOps = questions
      .map((doc) =>
        this.buildQuestionCleanupOperation(doc, normalizedId, summary),
      )
      .filter(Boolean);
    const essayOps = essays
      .map((doc) => this.buildEssayCleanupOperation(doc, normalizedId, summary))
      .filter(Boolean);

    if (questionOps.length > 0) {
      await this.questionModel.bulkWrite(questionOps as any[], {
        ordered: false,
      });
    }
    if (essayOps.length > 0) {
      await this.essayModel.bulkWrite(essayOps as any[], { ordered: false });
    }

    return summary;
  }

  /**
   * Quét question theo cursor để không giữ toàn bộ dữ liệu lớn trong bộ nhớ.
   */
  private async scanQuestions(input: {
    dictionaries: DictionaryAnnotationItem[];
    affectedDictionaryIds: Set<string>;
    summary: AnnotationSyncSummary;
    onProcessed: () => Promise<void>;
  }): Promise<void> {
    const cursor = this.questionModel
      .find({}, '_id content explanation options annotations')
      .sort({ _id: 1 })
      .lean()
      .cursor({ batchSize: DEFAULT_BATCH_SIZE });

    let processedInLoop = 0;
    let pendingOps: any[] = [];

    for await (const doc of cursor) {
      input.summary.scannedQuestions += 1;
      processedInLoop += 1;

      const patch = this.buildQuestionSyncPatch(
        doc,
        input.dictionaries,
        input.affectedDictionaryIds,
      );
      if (patch) {
        input.summary.updatedQuestions += 1;
        input.summary.addedAnnotations += patch.addedCount;
        input.summary.removedAnnotations += patch.removedCount;
        pendingOps.push({
          updateOne: {
            filter: { _id: doc._id },
            update: { $set: patch.update },
          },
        });
      }

      if (pendingOps.length >= DEFAULT_BATCH_SIZE) {
        await this.questionModel.bulkWrite(pendingOps, { ordered: false });
        pendingOps = [];
      }

      await input.onProcessed();
      if (processedInLoop % EVENT_LOOP_YIELD_INTERVAL === 0) {
        await this.yieldToEventLoop();
      }
    }

    if (pendingOps.length > 0) {
      await this.questionModel.bulkWrite(pendingOps, { ordered: false });
    }
  }

  /**
   * Quét essay giống question nhưng chỉ xử lý trường content.
   */
  private async scanEssays(input: {
    dictionaries: DictionaryAnnotationItem[];
    affectedDictionaryIds: Set<string>;
    summary: AnnotationSyncSummary;
    onProcessed: () => Promise<void>;
  }): Promise<void> {
    const cursor = this.essayModel
      .find({}, '_id content annotations')
      .sort({ _id: 1 })
      .lean()
      .cursor({ batchSize: DEFAULT_BATCH_SIZE });

    let processedInLoop = 0;
    let pendingOps: any[] = [];

    for await (const doc of cursor) {
      input.summary.scannedEssays += 1;
      processedInLoop += 1;

      const patch = this.buildEssaySyncPatch(
        doc,
        input.dictionaries,
        input.affectedDictionaryIds,
      );
      if (patch) {
        input.summary.updatedEssays += 1;
        input.summary.addedAnnotations += patch.addedCount;
        input.summary.removedAnnotations += patch.removedCount;
        pendingOps.push({
          updateOne: {
            filter: { _id: doc._id },
            update: { $set: patch.update },
          },
        });
      }

      if (pendingOps.length >= DEFAULT_BATCH_SIZE) {
        await this.essayModel.bulkWrite(pendingOps, { ordered: false });
        pendingOps = [];
      }

      await input.onProcessed();
      if (processedInLoop % EVENT_LOOP_YIELD_INTERVAL === 0) {
        await this.yieldToEventLoop();
      }
    }

    if (pendingOps.length > 0) {
      await this.essayModel.bulkWrite(pendingOps, { ordered: false });
    }
  }

  /**
   * Tạo patch cập nhật question sau khi merge annotation thủ công và auto annotation.
   */
  private buildQuestionSyncPatch(
    doc: any,
    dictionaries: DictionaryAnnotationItem[],
    affectedDictionaryIds: Set<string>,
  ) {
    const decoded = this.extractQuestionSources(doc);
    const mergedAnnotations = this.mergeAllAnnotations(
      doc.annotations,
      decoded,
    );
    const withoutAffected = mergedAnnotations.filter(
      (item) => !affectedDictionaryIds.has(sanitizeId(item.dictionaryId)),
    );
    const removedCount = mergedAnnotations.length - withoutAffected.length;

    const { nextAnnotations, addedCount } = this.addAutoAnnotations({
      annotations: withoutAffected,
      sources: decoded.sources,
      dictionaries,
    });
    const storedPayload = buildStoredQuestionPayloadWithMarkup({
      content: decoded.sources.content,
      explanation: decoded.sources.explanation,
      options: decoded.options,
      annotations: nextAnnotations,
    });

    const update = {
      content: storedPayload.content,
      explanation: storedPayload.explanation,
      options: storedPayload.options,
      annotations: nextAnnotations,
      updatedAt: new Date(),
    };

    if (!this.hasQuestionChanged(doc, update)) {
      return null;
    }

    return { update, addedCount, removedCount };
  }

  /**
   * Tạo patch cập nhật essay sau khi xử lý annotation trong content.
   */
  private buildEssaySyncPatch(
    doc: any,
    dictionaries: DictionaryAnnotationItem[],
    affectedDictionaryIds: Set<string>,
  ) {
    const decoded = decodeTextWithAnnotationMarkup(doc?.content || '');
    const sources = {
      content: decoded.text,
      explanation: '',
      options: [] as string[],
    };
    const markerAnnotations = decoded.annotations.map((item) => ({
      ...item,
      field: AnnotationField.CONTENT,
    }));
    const mergedAnnotations = this.mergeAllAnnotations(doc.annotations, {
      sources,
      markerAnnotations,
    });
    const withoutAffected = mergedAnnotations.filter(
      (item) => !affectedDictionaryIds.has(sanitizeId(item.dictionaryId)),
    );
    const removedCount = mergedAnnotations.length - withoutAffected.length;

    const { nextAnnotations, addedCount } = this.addAutoAnnotations({
      annotations: withoutAffected,
      sources,
      dictionaries,
    });
    const storedPayload = buildStoredEssayPayloadWithMarkup({
      content: sources.content,
      annotations: nextAnnotations,
    });
    const update = {
      content: storedPayload.content,
      annotations: nextAnnotations,
      updatedAt: new Date(),
    };

    if (
      update.content === doc?.content &&
      JSON.stringify(nextAnnotations) === JSON.stringify(doc?.annotations || [])
    ) {
      return null;
    }

    return { update, addedCount, removedCount };
  }

  /**
   * Bóc marker đã lưu trong question để lấy text sạch và annotation hiện có.
   */
  private extractQuestionSources(doc: any) {
    const decodedContent = decodeTextWithAnnotationMarkup(doc?.content || '');
    const decodedExplanation = decodeTextWithAnnotationMarkup(
      doc?.explanation || '',
    );
    const decodedOptions = (Array.isArray(doc?.options) ? doc.options : []).map(
      (option: any, index: number) => {
        const decodedOption = decodeTextWithAnnotationMarkup(
          option?.text || '',
        );
        return {
          option: {
            ...option,
            key: option?.key || String.fromCharCode(65 + index),
            text: decodedOption.text,
            isCorrect: Boolean(option?.isCorrect),
          },
          annotations: decodedOption.annotations,
        };
      },
    );

    return {
      sources: {
        content: decodedContent.text,
        explanation: decodedExplanation.text,
        options: decodedOptions.map((item) => item.option.text || ''),
      },
      options: decodedOptions.map((item) => item.option),
      markerAnnotations: [
        ...decodedContent.annotations.map((item) => ({
          ...item,
          field: AnnotationField.CONTENT,
        })),
        ...decodedExplanation.annotations.map((item) => ({
          ...item,
          field: AnnotationField.EXPLANATION,
        })),
        ...decodedOptions.flatMap((item, optionIndex) =>
          item.annotations.map((annotation) => ({
            ...annotation,
            field: AnnotationField.OPTION,
            optionIndex,
          })),
        ),
      ],
    };
  }

  /**
   * Gộp annotation trong field `annotations` và marker trong text, loại bỏ bản ghi lỗi.
   */
  private mergeAllAnnotations(
    annotations: unknown,
    decoded: {
      sources: { content: string; explanation: string; options: string[] };
      markerAnnotations: StoredAnnotation[];
    },
  ): StoredAnnotation[] {
    const merged = new Map<string, StoredAnnotation>();

    for (const item of Array.isArray(annotations) ? annotations : []) {
      this.pushValidAnnotation(merged, item, decoded.sources);
    }
    for (const item of decoded.markerAnnotations || []) {
      this.pushValidAnnotation(merged, item, decoded.sources);
    }

    return Array.from(merged.values()).sort((a, b) =>
      this.compareAnnotationPosition(a, b),
    );
  }

  /**
   * Thêm annotation nếu range còn hợp lệ trên text sạch.
   */
  private pushValidAnnotation(
    container: Map<string, StoredAnnotation>,
    item: any,
    sources: { content: string; explanation: string; options: string[] },
  ): void {
    const field = normalizeAnnotationField(item?.field);
    const optionIndex =
      field === AnnotationField.OPTION
        ? this.normalizeOptionIndex(item?.optionIndex)
        : null;
    if (field === AnnotationField.OPTION && optionIndex === null) return;

    const dictionaryId = sanitizeId(item?.dictionaryId);
    const source = this.getSourceByField(sources, field, optionIndex);
    const startIndex = Number(item?.startIndex);
    const endIndex = Number(item?.endIndex);
    if (!dictionaryId || !this.isRangeValid(source, startIndex, endIndex))
      return;

    const term = source.slice(startIndex, endIndex).trim();
    if (!term) return;

    const key = `${field}:${optionIndex ?? -1}:${startIndex}:${endIndex}:${dictionaryId}`;
    if (container.has(key)) return;
    container.set(key, {
      term,
      dictionaryId,
      startIndex,
      endIndex,
      field,
      ...(field === AnnotationField.OPTION ? { optionIndex } : {}),
    });
  }

  /**
   * Tìm và thêm annotation tự động, không ghi đè vùng đã được chú thích.
   */
  private addAutoAnnotations(input: {
    annotations: StoredAnnotation[];
    sources: { content: string; explanation: string; options: string[] };
    dictionaries: DictionaryAnnotationItem[];
  }): { nextAnnotations: StoredAnnotation[]; addedCount: number } {
    const nextAnnotations = [...input.annotations];
    let addedCount = 0;
    const candidates = this.collectAutoAnnotationCandidates(input).sort(
      (a, b) => this.compareAutoAnnotationCandidate(a, b),
    );

    for (const candidate of candidates) {
      if (
        this.isOverlappingRange(
          nextAnnotations,
          normalizeAnnotationField(candidate.field),
          candidate.optionIndex ?? null,
          candidate.startIndex,
          candidate.endIndex,
        )
      ) {
        continue;
      }
      nextAnnotations.push(candidate);
      addedCount += 1;
    }

    return {
      nextAnnotations: nextAnnotations.sort((a, b) =>
        this.compareAnnotationPosition(a, b),
      ),
      addedCount,
    };
  }

  /**
   * Thu thập vị trí có thể gắn annotation từ danh sách thuật ngữ đang bật.
   */
  private collectAutoAnnotationCandidates(input: {
    annotations: StoredAnnotation[];
    sources: { content: string; explanation: string; options: string[] };
    dictionaries: DictionaryAnnotationItem[];
  }): StoredAnnotation[] {
    const candidates: StoredAnnotation[] = [];
    const seen = new Set<string>();
    const pushByField = (
      dictionary: DictionaryAnnotationItem,
      field: AnnotationField,
      optionIndex: number | null = null,
    ) => {
      const source = this.getSourceByField(input.sources, field, optionIndex);
      if (!source) return;

      for (const range of this.findTermRanges(source, dictionary.term)) {
        if (
          this.isOverlappingRange(
            input.annotations,
            field,
            optionIndex,
            range.startIndex,
            range.endIndex,
          )
        ) {
          continue;
        }

        const key = `${field}:${optionIndex ?? -1}:${range.startIndex}:${range.endIndex}:${dictionary.dictionaryId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        candidates.push({
          term: source.slice(range.startIndex, range.endIndex),
          dictionaryId: dictionary.dictionaryId,
          startIndex: range.startIndex,
          endIndex: range.endIndex,
          field,
          ...(field === AnnotationField.OPTION ? { optionIndex } : {}),
        });
      }
    };

    for (const dictionary of input.dictionaries) {
      if (!dictionary.enabled || !dictionary.term) continue;
      pushByField(dictionary, AnnotationField.CONTENT);
      pushByField(dictionary, AnnotationField.EXPLANATION);
      input.sources.options.forEach((_, index) =>
        pushByField(dictionary, AnnotationField.OPTION, index),
      );
    }

    return candidates;
  }

  /**
   * Tìm range theo thuật ngữ, có kiểm tra boundary để không bắt nhầm bên trong từ khác.
   */
  private findTermRanges(sourceText: string, term: string) {
    if (!sourceText || !term) return [];
    const escapedTerm = escapeRegex(term.trim()).replace(/\s+/g, '\\s+');
    if (!escapedTerm) return [];

    const pattern = new RegExp(escapedTerm, 'giu');
    const ranges: Array<{ startIndex: number; endIndex: number }> = [];
    const firstTermChar = term.trim().charAt(0);
    const lastTermChar = term.trim().charAt(term.trim().length - 1);
    const mustCheckStartBoundary = this.isWordCharacter(firstTermChar);
    const mustCheckEndBoundary = this.isWordCharacter(lastTermChar);
    let match = pattern.exec(sourceText);

    while (match) {
      const startIndex = match.index;
      const endIndex = startIndex + match[0].length;
      const beforeChar =
        startIndex > 0 ? sourceText.charAt(startIndex - 1) : '';
      const afterChar =
        endIndex < sourceText.length ? sourceText.charAt(endIndex) : '';
      const invalidStart =
        mustCheckStartBoundary && this.isWordCharacter(beforeChar);
      const invalidEnd =
        mustCheckEndBoundary && this.isWordCharacter(afterChar);
      if (!invalidStart && !invalidEnd) {
        ranges.push({ startIndex, endIndex });
      }

      match = pattern.exec(sourceText);
    }

    return ranges;
  }

  /**
   * Tạo operation cleanup question khi dictionary bị xóa hoặc tắt.
   */
  private buildQuestionCleanupOperation(
    doc: any,
    dictionaryId: string,
    summary: CleanupSummary,
  ) {
    const stripped = this.stripAnnotationArrayByDictionaryId(
      doc.annotations,
      dictionaryId,
    );
    const content = typeof doc?.content === 'string' ? doc.content : '';
    const explanation =
      typeof doc?.explanation === 'string' ? doc.explanation : '';
    const options = Array.isArray(doc?.options) ? doc.options : [];
    const contentMarkerCount = countAnnotationMarkupByDictionaryId(
      content,
      dictionaryId,
    );
    const explanationMarkerCount = countAnnotationMarkupByDictionaryId(
      explanation,
      dictionaryId,
    );
    let optionsMarkerCount = 0;

    const nextOptions = options.map((option: any) => {
      const text = typeof option?.text === 'string' ? option.text : '';
      const markerCount = countAnnotationMarkupByDictionaryId(
        text,
        dictionaryId,
      );
      optionsMarkerCount += markerCount;
      return markerCount > 0
        ? {
            ...option,
            text: stripAnnotationMarkupByDictionaryId(text, dictionaryId),
          }
        : option;
    });
    const update = {
      annotations: stripped.nextAnnotations,
      content:
        contentMarkerCount > 0
          ? stripAnnotationMarkupByDictionaryId(content, dictionaryId)
          : content,
      explanation:
        explanationMarkerCount > 0
          ? stripAnnotationMarkupByDictionaryId(explanation, dictionaryId)
          : explanation,
      options: nextOptions,
      updatedAt: new Date(),
    };
    const changed =
      stripped.removedCount > 0 ||
      contentMarkerCount > 0 ||
      explanationMarkerCount > 0 ||
      optionsMarkerCount > 0;
    if (!changed) return null;

    summary.questions.updated += 1;
    summary.questions.removedAnnotations += stripped.removedCount;
    summary.questions.removedMarkers +=
      contentMarkerCount + explanationMarkerCount + optionsMarkerCount;
    return {
      updateOne: {
        filter: { _id: doc._id },
        update: { $set: update },
      },
    };
  }

  /**
   * Tạo operation cleanup essay khi dictionary bị xóa hoặc tắt.
   */
  private buildEssayCleanupOperation(
    doc: any,
    dictionaryId: string,
    summary: CleanupSummary,
  ) {
    const stripped = this.stripAnnotationArrayByDictionaryId(
      doc.annotations,
      dictionaryId,
    );
    const content = typeof doc?.content === 'string' ? doc.content : '';
    const markerCount = countAnnotationMarkupByDictionaryId(
      content,
      dictionaryId,
    );
    const changed = stripped.removedCount > 0 || markerCount > 0;
    if (!changed) return null;

    summary.essays.updated += 1;
    summary.essays.removedAnnotations += stripped.removedCount;
    summary.essays.removedMarkers += markerCount;
    return {
      updateOne: {
        filter: { _id: doc._id },
        update: {
          $set: {
            annotations: stripped.nextAnnotations,
            content:
              markerCount > 0
                ? stripAnnotationMarkupByDictionaryId(content, dictionaryId)
                : content,
            updatedAt: new Date(),
          },
        },
      },
    };
  }

  /**
   * Loại annotation thuộc một dictionary khỏi mảng annotations.
   */
  private stripAnnotationArrayByDictionaryId(
    annotations: unknown,
    dictionaryId: string,
  ): { nextAnnotations: StoredAnnotation[]; removedCount: number } {
    const source = Array.isArray(annotations) ? annotations : [];
    let removedCount = 0;
    const nextAnnotations = source.filter((item: any) => {
      if (sanitizeId(item?.dictionaryId) === dictionaryId) {
        removedCount += 1;
        return false;
      }
      return true;
    }) as StoredAnnotation[];

    return { nextAnnotations, removedCount };
  }

  /**
   * Chuẩn hóa danh sách dictionary đầu vào và loại trùng id.
   */
  private normalizeDictionaryItems(
    dictionaries: DictionaryAnnotationItem[],
  ): DictionaryAnnotationItem[] {
    const mapById = new Map<string, DictionaryAnnotationItem>();
    for (const item of Array.isArray(dictionaries) ? dictionaries : []) {
      const dictionaryId = sanitizeId(item?.dictionaryId);
      if (!dictionaryId) continue;
      mapById.set(dictionaryId, {
        dictionaryId,
        term: String(item?.term || '').trim(),
        enabled: Boolean(item?.enabled),
      });
    }
    return Array.from(mapById.values());
  }

  /**
   * Lấy source text tương ứng với field annotation.
   */
  private getSourceByField(
    sources: { content: string; explanation: string; options: string[] },
    field: AnnotationField,
    optionIndex: number | null = null,
  ): string {
    if (field === AnnotationField.EXPLANATION) return sources.explanation || '';
    if (field === AnnotationField.OPTION) {
      return optionIndex === null ? '' : sources.options[optionIndex] || '';
    }
    return sources.content || '';
  }

  /**
   * Chuẩn hóa optionIndex để tránh lưu annotation option không hợp lệ.
   */
  private normalizeOptionIndex(value: unknown): number | null {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
  }

  /**
   * Kiểm tra range annotation nằm trong source text.
   */
  private isRangeValid(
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

  /**
   * Kiểm tra vùng mới có đè lên annotation hiện có hay không.
   */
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

  /**
   * Sắp xếp annotation theo field, option và vị trí trong text.
   */
  private compareAnnotationPosition(
    a: StoredAnnotation,
    b: StoredAnnotation,
  ): number {
    const fieldA = normalizeAnnotationField(a.field);
    const fieldB = normalizeAnnotationField(b.field);
    if (FIELD_ORDER[fieldA] !== FIELD_ORDER[fieldB]) {
      return FIELD_ORDER[fieldA] - FIELD_ORDER[fieldB];
    }
    if ((a.optionIndex ?? -1) !== (b.optionIndex ?? -1)) {
      return (a.optionIndex ?? -1) - (b.optionIndex ?? -1);
    }
    if (a.startIndex !== b.startIndex) return a.startIndex - b.startIndex;
    return a.endIndex - b.endIndex;
  }

  /**
   * Ưu tiên match dài hơn trong cùng vùng để tránh thuật ngữ ngắn chiếm thuật ngữ dài.
   */
  private compareAutoAnnotationCandidate(
    a: StoredAnnotation,
    b: StoredAnnotation,
  ): number {
    const positionCompare = this.compareAnnotationPosition(a, b);
    if (positionCompare !== 0 && a.startIndex !== b.startIndex) {
      return positionCompare;
    }

    const lengthDiff = b.endIndex - b.startIndex - (a.endIndex - a.startIndex);
    if (lengthDiff !== 0) return lengthDiff;
    return sanitizeId(a.dictionaryId).localeCompare(
      sanitizeId(b.dictionaryId),
      'vi',
    );
  }

  /**
   * So sánh payload mới và document cũ để tránh update không cần thiết.
   */
  private hasQuestionChanged(
    doc: any,
    update: Record<string, unknown>,
  ): boolean {
    return (
      update.content !== doc?.content ||
      update.explanation !== doc?.explanation ||
      JSON.stringify(update.options || []) !==
        JSON.stringify(doc?.options || []) ||
      JSON.stringify(update.annotations || []) !==
        JSON.stringify(doc?.annotations || [])
    );
  }

  /**
   * Nhận diện ký tự thuộc từ để kiểm tra boundary Unicode.
   */
  private isWordCharacter(char: string): boolean {
    return Boolean(char) && /[\p{L}\p{N}_]/u.test(char);
  }

  /**
   * Tạo regex tìm marker theo dictionaryId.
   */
  private createDictionaryMarkerRegex(dictionaryId: string): RegExp {
    return new RegExp(
      `\\{\\{[^{}]*-\\s*${escapeRegex(dictionaryId)}\\s*\\}\\}`,
      'i',
    );
  }

  /**
   * Nhường event loop định kỳ để request polling không bị nghẽn khi job chạy lâu.
   */
  private async yieldToEventLoop(): Promise<void> {
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
  }
}
