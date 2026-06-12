import { BadRequestException, Injectable } from '@nestjs/common';
import { decodeTextWithAnnotationMarkup } from '../../../common/utils/annotation-markup.util';
import {
  AnnotationField,
  buildStoredEssayPayloadWithMarkup,
  normalizeAnnotationField,
  StoredAnnotation,
} from '../../../common/utils/question-annotation-storage.util';
import {
  capitalizeFirstCharacter,
  normalizeQuestionContent,
  sanitizeId,
} from '../../../common/utils/text-sanitizer.util';
import { CurrentUserEditorInfo } from '../../../common/utils/current-user-editor.util';
import { CreateEssayRequestDto } from '../dto/request/create-essay.request.dto';
import { UpdateEssayRequestDto } from '../dto/request/update-essay.request.dto';
import { Essay } from '../schemas/essay.schema';

export type NormalizedEssayPayload = Omit<Partial<Essay>, 'annotations'> & {
  content?: string;
  annotations?: StoredAnnotation[];
};

@Injectable()
export class EssayPayloadNormalizerService {
  /**
   * Chuẩn hóa payload tạo mới để mọi đường ghi dữ liệu đều lưu cùng một định dạng.
   */
  normalizeCreate(
    dto: CreateEssayRequestDto,
    editorInfo?: CurrentUserEditorInfo | null,
  ): NormalizedEssayPayload {
    const content = this.normalizeContent(dto.content);
    const annotations = this.normalizeAnnotations(dto.annotations, content);
    const storedPayload = buildStoredEssayPayloadWithMarkup({
      content,
      annotations,
    });

    return {
      content: storedPayload.content,
      tag: this.normalizeOptionalText(dto.tag),
      category: dto.category,
      topicNumber: this.normalizeTopicNumber(dto.topicNumber),
      keywords: this.normalizeKeywords(dto.keywords),
      annotations,
      isVerified: Boolean(dto.isVerified),
      isLawUpdating: Boolean(dto.isLawUpdating),
      isPriority: Boolean(dto.isPriority),
      lastEditedBy: editorInfo || null,
    };
  }

  /**
   * Chuẩn hóa payload cập nhật, chỉ ghi các field client thực sự gửi lên.
   */
  normalizeUpdate(
    dto: UpdateEssayRequestDto,
    currentEssay: Partial<Essay>,
    editorInfo?: CurrentUserEditorInfo | null,
  ): NormalizedEssayPayload {
    this.assertHasUpdateData(dto);

    const updateData: NormalizedEssayPayload = {};
    const hasContent = dto.content !== undefined;
    const decodedCurrentContent = decodeTextWithAnnotationMarkup(
      currentEssay.content || '',
    ).text;
    const content = hasContent
      ? this.normalizeContent(dto.content)
      : decodedCurrentContent;

    if (hasContent) {
      updateData.content = content;
    }

    if (dto.tag !== undefined) {
      updateData.tag = this.normalizeOptionalText(dto.tag);
    }
    if (dto.category !== undefined) {
      updateData.category = dto.category;
    }
    if (dto.topicNumber !== undefined) {
      updateData.topicNumber = this.normalizeTopicNumber(dto.topicNumber);
    }
    if (dto.keywords !== undefined) {
      updateData.keywords = this.normalizeKeywords(dto.keywords);
    }
    if (dto.isVerified !== undefined) {
      updateData.isVerified = Boolean(dto.isVerified);
    }
    if (dto.isLawUpdating !== undefined) {
      updateData.isLawUpdating = Boolean(dto.isLawUpdating);
    }
    if (dto.isPriority !== undefined) {
      updateData.isPriority = Boolean(dto.isPriority);
    }

    if (dto.annotations !== undefined || hasContent) {
      // Khi đổi nội dung mà client không gửi annotations, cần xóa chú thích cũ để tránh lệch vị trí marker.
      const annotationSource =
        dto.annotations !== undefined ? dto.annotations : [];
      const annotations = this.normalizeAnnotations(
        annotationSource,
        content,
      );
      const storedPayload = buildStoredEssayPayloadWithMarkup({
        content,
        annotations,
      });

      updateData.content = storedPayload.content;
      updateData.annotations = annotations;
    }

    if (editorInfo) {
      updateData.lastEditedBy = editorInfo;
    }

    return updateData;
  }

  /**
   * Tạo khóa so trùng từ content sạch, bỏ marker annotation để tránh sai lệch.
   */
  buildDuplicateKey(value: unknown): string {
    const decoded = decodeTextWithAnnotationMarkup(String(value ?? '')).text;
    return normalizeQuestionContent(decoded).toLowerCase();
  }

  /**
   * Bóc marker annotation để response chỉ trả content sạch cho client.
   */
  decodeStoredContent(value: unknown) {
    return decodeTextWithAnnotationMarkup(String(value ?? ''));
  }

  private assertHasUpdateData(dto: UpdateEssayRequestDto): void {
    if (!dto || Object.keys(dto).length === 0) {
      throw new BadRequestException('Dữ liệu cập nhật không được để trống.');
    }
  }

  private normalizeContent(value: unknown): string {
    const content = capitalizeFirstCharacter(normalizeQuestionContent(value));
    if (content.length < 10) {
      throw new BadRequestException(
        'Nội dung câu hỏi tự luận phải có ít nhất 10 ký tự.',
      );
    }

    return content;
  }

  private normalizeOptionalText(value: unknown): string {
    return value === null || value === undefined
      ? ''
      : normalizeQuestionContent(value);
  }

  private normalizeTopicNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;

    const topicNumber = Number(value);
    if (!Number.isInteger(topicNumber) || topicNumber < 1 || topicNumber > 14) {
      throw new BadRequestException(
        'Chuyên đề phải là số từ 1 đến 14 nếu có nhập.',
      );
    }

    return topicNumber;
  }

  private normalizeKeywords(value: unknown): string[] {
    const keywords = Array.isArray(value) ? value : [];
    return Array.from(
      new Set(
        keywords.map((item) => normalizeQuestionContent(item)).filter(Boolean),
      ),
    ).slice(0, 20);
  }

  private normalizeAnnotations(
    annotations: unknown,
    content: string,
  ): StoredAnnotation[] {
    if (!Array.isArray(annotations)) return [];

    const source = typeof content === 'string' ? content : '';
    const sourceLower = source.toLowerCase();
    const usedRanges = new Set<string>();

    return annotations
      .map((item) => this.normalizeAnnotation(item, source, sourceLower, usedRanges))
      .filter((item): item is StoredAnnotation => Boolean(item))
      .sort((a, b) => a.startIndex - b.startIndex || a.endIndex - b.endIndex);
  }

  private normalizeAnnotation(
    item: unknown,
    source: string,
    sourceLower: string,
    usedRanges: Set<string>,
  ): StoredAnnotation | null {
    const sourceLength = source.length;
    const data = (item || {}) as Record<string, unknown>;
    const field = normalizeAnnotationField(String(data.field || 'content'));
    if (field !== AnnotationField.CONTENT) return null;

    const term = normalizeQuestionContent(data.term);
    if (!term) return null;

    let startIndex = Number(data.startIndex);
    let endIndex = Number(data.endIndex);
    const hasValidRange =
      Number.isInteger(startIndex) &&
      Number.isInteger(endIndex) &&
      startIndex >= 0 &&
      endIndex > startIndex &&
      endIndex <= sourceLength;

    if (!hasValidRange) {
      const foundRange = this.findAvailableRange({
        term,
        sourceLength,
        sourceLower,
        usedRanges,
      });
      if (!foundRange) return null;
      startIndex = foundRange.startIndex;
      endIndex = foundRange.endIndex;
    }

    const rangeKey = `${startIndex}:${endIndex}`;
    if (usedRanges.has(rangeKey)) return null;
    usedRanges.add(rangeKey);

    const termFromRange = normalizeQuestionContent(
      source.slice(startIndex, endIndex),
    );
    if (!termFromRange) return null;

    return {
      term: termFromRange,
      dictionaryId: sanitizeId(data.dictionaryId),
      startIndex,
      endIndex,
      field: AnnotationField.CONTENT,
      optionIndex: null,
    };
  }

  private findAvailableRange(input: {
    term: string;
    sourceLength: number;
    sourceLower: string;
    usedRanges: Set<string>;
  }): { startIndex: number; endIndex: number } | null {
    const termLower = input.term.toLowerCase();
    let searchFrom = 0;

    while (searchFrom < input.sourceLength) {
      const foundAt = input.sourceLower.indexOf(termLower, searchFrom);
      if (foundAt < 0) return null;

      const range = {
        startIndex: foundAt,
        endIndex: foundAt + input.term.length,
      };
      if (!input.usedRanges.has(`${range.startIndex}:${range.endIndex}`)) {
        return range;
      }

      searchFrom = foundAt + 1;
    }

    return null;
  }
}
