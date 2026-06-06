import {
  DecodedAnnotation,
  encodeTextWithAnnotationMarkup,
} from './annotation-markup.util';

export enum AnnotationField {
  CONTENT = 'content',
  OPTION = 'option',
  EXPLANATION = 'explanation',
}

export interface StoredAnnotation extends DecodedAnnotation {
  field?: AnnotationField | string;
  optionIndex?: number | null;
}

/**
 * Chuẩn hóa field annotation để tránh lưu giá trị ngoài phạm vi hỗ trợ.
 */
export function normalizeAnnotationField(value?: string): AnnotationField {
  if (value === AnnotationField.OPTION) return AnnotationField.OPTION;
  if (value === AnnotationField.EXPLANATION) return AnnotationField.EXPLANATION;
  return AnnotationField.CONTENT;
}

/**
 * Lấy danh sách annotation theo field và optionIndex.
 */
function getAnnotationsByField(
  annotations: StoredAnnotation[] = [],
  field: AnnotationField,
  optionIndex: number | null = null,
): StoredAnnotation[] {
  return (Array.isArray(annotations) ? annotations : []).filter((item) => {
    const normalizedField = normalizeAnnotationField(item?.field);
    if (field === AnnotationField.OPTION) {
      return (
        normalizedField === AnnotationField.OPTION &&
        Number(item?.optionIndex) === Number(optionIndex)
      );
    }

    return normalizedField === field;
  });
}

/**
 * Tạo payload question có marker annotation trong content/explanation/options.
 */
export function buildStoredQuestionPayloadWithMarkup(input: {
  content?: string;
  explanation?: string;
  options?: Array<Record<string, unknown>>;
  annotations?: StoredAnnotation[];
}) {
  const annotations = Array.isArray(input.annotations) ? input.annotations : [];
  const result: Record<string, unknown> = {};

  result.content = encodeTextWithAnnotationMarkup(
    input.content || '',
    getAnnotationsByField(annotations, AnnotationField.CONTENT),
  );

  result.explanation = encodeTextWithAnnotationMarkup(
    input.explanation || '',
    getAnnotationsByField(annotations, AnnotationField.EXPLANATION),
  );

  result.options = (Array.isArray(input.options) ? input.options : []).map(
    (option, optionIndex) => ({
      ...option,
      text: encodeTextWithAnnotationMarkup(
        typeof option?.text === 'string' ? option.text : '',
        getAnnotationsByField(
          annotations,
          AnnotationField.OPTION,
          optionIndex,
        ),
      ),
    }),
  );

  return result;
}

/**
 * Tạo payload essay có marker annotation trong content.
 */
export function buildStoredEssayPayloadWithMarkup(input: {
  content?: string;
  annotations?: StoredAnnotation[];
}) {
  const annotations = Array.isArray(input.annotations) ? input.annotations : [];

  return {
    content: encodeTextWithAnnotationMarkup(
      input.content || '',
      getAnnotationsByField(annotations, AnnotationField.CONTENT),
    ),
  };
}
