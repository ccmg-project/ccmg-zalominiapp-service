import { Injectable } from '@nestjs/common';
import {
  AnnotationField,
  StoredAnnotation,
  normalizeAnnotationField,
} from '../../../common/utils/question-annotation-storage.util';
import {
  escapeRegex,
  sanitizeId,
} from '../../../common/utils/text-sanitizer.util';

export interface DictionaryAnnotationItem {
  dictionaryId: string;
  translations: Record<string, any>;
  enabled: boolean;
}

interface AnnotationSources {
  content: string;
  explanation: string;
  options: string[];
}

const FIELD_ORDER = {
  [AnnotationField.CONTENT]: 0,
  [AnnotationField.OPTION]: 1,
  [AnnotationField.EXPLANATION]: 2,
};

@Injectable()
export class DictionaryAnnotationProcessorService {
  /**
   * Gộp annotation trong field `annotations` và marker trong text, loại bỏ bản ghi lỗi.
   */
  mergeAllAnnotations(
    annotations: unknown,
    decoded: {
      sources: AnnotationSources;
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
   * Tìm và thêm annotation tự động, không ghi đè vùng đã được chú thích.
   * Cập nhật: Lấy thuật ngữ tương ứng với `language` đang xử lý. Bỏ qua nếu không có bản dịch.
   */
  addAutoAnnotations(input: {
    annotations: StoredAnnotation[];
    sources: AnnotationSources;
    dictionaries: DictionaryAnnotationItem[];
    language: string; // Ngôn ngữ đang được xử lý (VD: 'vi', 'en')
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
   * Loại annotation thuộc một dictionary khỏi mảng annotations.
   */
  stripAnnotationArrayByDictionaryId(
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
  normalizeDictionaryItems(
    dictionaries: DictionaryAnnotationItem[],
  ): DictionaryAnnotationItem[] {
    const mapById = new Map<string, DictionaryAnnotationItem>();
    for (const item of Array.isArray(dictionaries) ? dictionaries : []) {
      const dictionaryId = sanitizeId(item?.dictionaryId);
      if (!dictionaryId) continue;
      
      // Đảm bảo translations luôn là object
      const translations = (item?.translations && typeof item.translations === 'object') 
        ? item.translations 
        : {};
        
      mapById.set(dictionaryId, {
        dictionaryId,
        translations,
        enabled: Boolean(item?.enabled),
      });
    }
    return Array.from(mapById.values());
  }

  /**
   * So sánh payload mới và document cũ để tránh update không cần thiết.
   */
  hasQuestionChanged(doc: any, update: Record<string, unknown>): boolean {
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
   * Tạo regex tìm marker theo dictionaryId.
   */
  createDictionaryMarkerRegex(dictionaryId: string): RegExp {
    return new RegExp(
      `\\{\\{[^{}]*-\\s*${escapeRegex(dictionaryId)}\\s*\\}\\}`,
      'i',
    );
  }

  /**
   * Thêm annotation nếu range còn hợp lệ trên text sạch.
   */
  private pushValidAnnotation(
    container: Map<string, StoredAnnotation>,
    item: any,
    sources: AnnotationSources,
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
    if (!dictionaryId || !this.isRangeValid(source, startIndex, endIndex)) {
      return;
    }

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
   * Thu thập vị trí có thể gắn annotation từ danh sách thuật ngữ đang bật.
   */
  private collectAutoAnnotationCandidates(input: {
    annotations: StoredAnnotation[];
    sources: AnnotationSources;
    dictionaries: DictionaryAnnotationItem[];
    language: string;
  }): StoredAnnotation[] {
    const candidates: StoredAnnotation[] = [];
    const seen = new Set<string>();
    
    // pushByField nhận thêm tham số term đã được dịch
    const pushByField = (
      dictionary: DictionaryAnnotationItem,
      translatedTerm: string,
      field: AnnotationField,
      optionIndex: number | null = null,
    ) => {
      const source = this.getSourceByField(input.sources, field, optionIndex);
      if (!source) return;

      for (const range of this.findTermRanges(source, translatedTerm)) {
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
      if (!dictionary.enabled) continue;
      
      // Lấy term dịch tương ứng với language hiện tại
      const translationObj = dictionary.translations?.[input.language] as any;
      const translatedTerm = typeof translationObj === 'string' ? translationObj : translationObj?.term;
      if (!translatedTerm) continue; // Bỏ qua nếu không có bản dịch
      
      pushByField(dictionary, translatedTerm, AnnotationField.CONTENT);
      pushByField(dictionary, translatedTerm, AnnotationField.EXPLANATION);
      input.sources.options.forEach((_, index) =>
        pushByField(dictionary, translatedTerm, AnnotationField.OPTION, index),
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
   * Lấy source text tương ứng với field annotation.
   */
  private getSourceByField(
    sources: AnnotationSources,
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
   * Nhận diện ký tự thuộc từ để kiểm tra boundary Unicode.
   */
  private isWordCharacter(char: string): boolean {
    return Boolean(char) && /[\p{L}\p{N}_]/u.test(char);
  }
}
