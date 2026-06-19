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
} from '../../../common/utils/question-annotation-storage.util';
import { sanitizeId } from '../../../common/utils/text-sanitizer.util';
import { Essay, EssayDocument } from '../../essays/schemas/essay.schema';
import {
  Question,
  QuestionDocument,
} from '../../question/schemas/question.schema';
import { Dictionary, DictionaryDocument } from '../schemas/dictionary.schema';
import {
  DictionaryAnnotationItem,
  DictionaryAnnotationProcessorService,
} from './dictionary-annotation-processor.service';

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

export interface AutoAnnotationDictionaryItem {
  dictionaryId: string;
  term: string;
  enabled: boolean;
}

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
    private readonly annotationProcessor: DictionaryAnnotationProcessorService,
  ) {}

  /**
   * Tạo danh sách annotation tự động cho một payload câu hỏi trước khi lưu DB.
   */
  async buildQuestionAutoAnnotations(payload: {
    content?: string;
    explanation?: string;
    options?: Array<Record<string, unknown>>;
    annotations?: StoredAnnotation[];
  }, dictionaries?: AutoAnnotationDictionaryItem[]): Promise<StoredAnnotation[]> {
    const normalizedDictionaries = dictionaries
      ? this.annotationProcessor.normalizeDictionaryItems(dictionaries)
      : await this.getAutoAnnotationDictionaries();
    if (normalizedDictionaries.length === 0) {
      return Array.isArray(payload.annotations) ? payload.annotations : [];
    }

    const decoded = this.extractQuestionSources(payload);
    const affectedDictionaryIds = new Set(
      normalizedDictionaries.map((item) => item.dictionaryId),
    );
    const mergedAnnotations = this.annotationProcessor.mergeAllAnnotations(
      payload.annotations,
      decoded,
    );
    const manualAnnotations = mergedAnnotations.filter(
      (item) => !affectedDictionaryIds.has(sanitizeId(item.dictionaryId)),
    );
    const { nextAnnotations } = this.annotationProcessor.addAutoAnnotations({
      annotations: manualAnnotations,
      sources: decoded.sources,
      dictionaries: normalizedDictionaries,
    });

    return nextAnnotations;
  }

  /**
   * Lấy danh sách thuật ngữ auto-annotate một lần để các luồng import không query lại theo từng dòng.
   */
  async getAutoAnnotationDictionaries(): Promise<AutoAnnotationDictionaryItem[]> {
    const dictionaries = await this.dictionaryModel
      .find({ autoAnnotateEnabled: true })
      .exec();

    return this.annotationProcessor.normalizeDictionaryItems(
      dictionaries.map((dictionary) => ({
        dictionaryId: String(dictionary._id),
        term: dictionary.term,
        enabled: dictionary.autoAnnotateEnabled,
      })),
    );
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
    const dictionaries = this.annotationProcessor.normalizeDictionaryItems(
      input.dictionaries,
    );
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

    const markerRegex = this.annotationProcessor.createDictionaryMarkerRegex(normalizedId);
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
    const mergedAnnotations = this.annotationProcessor.mergeAllAnnotations(
      doc.annotations,
      decoded,
    );
    const withoutAffected = mergedAnnotations.filter(
      (item) => !affectedDictionaryIds.has(sanitizeId(item.dictionaryId)),
    );
    const removedCount = mergedAnnotations.length - withoutAffected.length;

    const { nextAnnotations, addedCount } =
      this.annotationProcessor.addAutoAnnotations({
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

    if (!this.annotationProcessor.hasQuestionChanged(doc, update)) {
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
    const mergedAnnotations = this.annotationProcessor.mergeAllAnnotations(
      doc.annotations,
      {
        sources,
        markerAnnotations,
      },
    );
    const withoutAffected = mergedAnnotations.filter(
      (item) => !affectedDictionaryIds.has(sanitizeId(item.dictionaryId)),
    );
    const removedCount = mergedAnnotations.length - withoutAffected.length;

    const { nextAnnotations, addedCount } =
      this.annotationProcessor.addAutoAnnotations({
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
   * Tạo operation cleanup question khi dictionary bị xóa hoặc tắt.
   */
  private buildQuestionCleanupOperation(
    doc: any,
    dictionaryId: string,
    summary: CleanupSummary,
  ) {
    const stripped = this.annotationProcessor.stripAnnotationArrayByDictionaryId(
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
    const stripped = this.annotationProcessor.stripAnnotationArrayByDictionaryId(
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
   * Nhường event loop định kỳ để request polling không bị nghẽn khi job chạy lâu.
   */
  private async yieldToEventLoop(): Promise<void> {
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
  }
}
