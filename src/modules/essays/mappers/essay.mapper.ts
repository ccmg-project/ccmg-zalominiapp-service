import { decodeTextWithAnnotationMarkup } from '../../../common/utils/annotation-markup.util';
import {
  normalizeQuestionContent,
  sanitizeId,
} from '../../../common/utils/text-sanitizer.util';
import { EssayResponseDto } from '../dto/response/essay.response.dto';
import { EssayDocument } from '../schemas/essay.schema';

export class EssayMapper {
  static toDto(essay: EssayDocument): EssayResponseDto {
    const decodedContent = decodeTextWithAnnotationMarkup(essay.content || '');
    const annotations = this.mergeAnnotations(
      essay.annotations || [],
      decodedContent.annotations,
    );

    return {
      id: essay._id.toString(),
      content: decodedContent.text,
      tag: essay.tag,
      category: essay.category,
      topicNumber: essay.topicNumber ?? null,
      keywords: essay.keywords ?? [],
      isVerified: essay.isVerified,
      isLawUpdating: essay.isLawUpdating,
      isPriority: Boolean(essay.isPriority),
      annotations,
      lastEditedBy: essay.lastEditedBy
        ? {
            id: sanitizeId(essay.lastEditedBy.id),
            username: sanitizeId(essay.lastEditedBy.username),
            displayName: sanitizeId(essay.lastEditedBy.displayName),
          }
        : null,
      createdAt: essay.createdAt,
      updatedAt: essay.updatedAt,
    };
  }

  static toDtos(essays: EssayDocument[]): EssayResponseDto[] {
    return essays.map((essay) => this.toDto(essay));
  }

  /**
   * Gộp annotation từ field riêng và marker trong content để không mất chú thích khi hiển thị.
   */
  private static mergeAnnotations(
    storedAnnotations: Array<Record<string, any>>,
    markerAnnotations: Array<Record<string, any>>,
  ) {
    const mergedMap = new Map<string, any>();

    [...markerAnnotations, ...storedAnnotations].forEach((item) => {
      const term = normalizeQuestionContent(item?.term);
      const startIndex = Number(item?.startIndex);
      const endIndex = Number(item?.endIndex);
      if (
        !term ||
        !Number.isInteger(startIndex) ||
        !Number.isInteger(endIndex) ||
        startIndex < 0 ||
        endIndex <= startIndex
      ) {
        return;
      }

      const key = `${startIndex}:${endIndex}`;
      if (!mergedMap.has(key)) {
        mergedMap.set(key, {
          term,
          dictionaryId: sanitizeId(item?.dictionaryId),
          startIndex,
          endIndex,
          field: 'content',
        });
        return;
      }

      const current = mergedMap.get(key);
      const dictionaryId = sanitizeId(item?.dictionaryId);
      if (!current.dictionaryId && dictionaryId) {
        current.dictionaryId = dictionaryId;
      }
    });

    return Array.from(mergedMap.values()).sort(
      (a, b) => a.startIndex - b.startIndex || a.endIndex - b.endIndex,
    );
  }
}
