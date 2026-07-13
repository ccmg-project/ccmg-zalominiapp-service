import { ExamCategory } from 'src/modules/exams/public-api';

const buildTopicRange = (start: number, end: number): number[] => {
  const result: number[] = [];
  for (let value = start; value <= end; value += 1) {
    result.push(value);
  }
  return result;
};

export type ExamCompositionValidationRule =
  | { type: 'min_per_topic'; topics: readonly number[]; min: number }
  | { type: 'min_total_in_topics'; topics: readonly number[]; min: number }
  | {
      type: 'exact_count_per_topic';
      topicCounts: Readonly<Record<number, number>>;
    };

export type ExamCompositionRandomStep =
  | {
      type: 'min_per_topic';
      topics: readonly number[];
      min: number;
      label: string;
    }
  | {
      type: 'pick_count_from_topics';
      topics: readonly number[];
      count: number;
      label: string;
    };

export interface ExamCompositionRule {
  total: number;
  allowedTopics: readonly number[];
  validationRules: readonly ExamCompositionValidationRule[];
  randomPlan: readonly ExamCompositionRandomStep[];
}

/**
 * Công thức phân bổ câu hỏi cho đề trắc nghiệm theo nghiệp vụ quản trị.
 */
export const MULTIPLE_CHOICE_EXAM_COMPOSITION_RULES: Readonly<
  Record<ExamCategory, ExamCompositionRule>
> = Object.freeze({
  [ExamCategory.CO_SO]: Object.freeze({
    total: 40,
    allowedTopics: Object.freeze(buildTopicRange(1, 12)),
    validationRules: Object.freeze([
      Object.freeze({
        type: 'min_per_topic',
        topics: Object.freeze(buildTopicRange(1, 12)),
        min: 1,
      }),
      Object.freeze({
        type: 'min_total_in_topics',
        topics: Object.freeze([1, 2, 3]),
        min: 17,
      }),
    ]),
    randomPlan: Object.freeze([
      Object.freeze({
        type: 'min_per_topic',
        topics: Object.freeze(buildTopicRange(1, 12)),
        min: 1,
        label: 'mỗi chuyên đề từ 1 đến 12 có tối thiểu 1 câu',
      }),
      Object.freeze({
        type: 'pick_count_from_topics',
        topics: Object.freeze([1, 2, 3]),
        count: 14,
        label: 'bổ sung 14 câu từ chuyên đề 1 đến 3',
      }),
      Object.freeze({
        type: 'pick_count_from_topics',
        topics: Object.freeze(buildTopicRange(1, 12)),
        count: 14,
        label: 'bổ sung 14 câu còn lại từ chuyên đề 1 đến 12',
      }),
    ]),
  }),
  [ExamCategory.CHUYEN_MON]: Object.freeze({
    total: 40,
    allowedTopics: Object.freeze([13, 14]),
    validationRules: Object.freeze([
      Object.freeze({
        type: 'exact_count_per_topic',
        topicCounts: Object.freeze({ 13: 20, 14: 20 }),
      }),
    ]),
    randomPlan: Object.freeze([
      Object.freeze({
        type: 'pick_count_from_topics',
        topics: Object.freeze([13]),
        count: 20,
        label: 'chọn 20 câu từ chuyên đề 13',
      }),
      Object.freeze({
        type: 'pick_count_from_topics',
        topics: Object.freeze([14]),
        count: 20,
        label: 'chọn 20 câu từ chuyên đề 14',
      }),
    ]),
  }),
});
