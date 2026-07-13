import { BadRequestException, Injectable } from '@nestjs/common';
import { ExamCategory } from 'src/modules/exams/public-api';
import {
  ExamCompositionRule,
  MULTIPLE_CHOICE_EXAM_COMPOSITION_RULES,
} from '../constants/exam-composition-rules.constant';

@Injectable()
export class ExamCompositionRuleService {
  /**
   * Lấy rule theo category, chỉ chấp nhận enum đang hỗ trợ của hệ thống.
   */
  getRule(category: ExamCategory): ExamCompositionRule {
    const rule = MULTIPLE_CHOICE_EXAM_COMPOSITION_RULES[category];
    if (!rule) {
      throw new BadRequestException(
        'Danh mục bộ đề không hợp lệ để áp dụng công thức phân bổ chuyên đề.',
      );
    }
    return rule;
  }

  /**
   * Kiểm tra số lượng và phân bổ chuyên đề của đề trắc nghiệm trước khi lưu.
   */
  validateMultipleChoiceComposition(
    category: ExamCategory,
    topicNumbers: Array<number | null | undefined>,
  ): void {
    const rule = this.getRule(category);
    const normalizedTopicNumbers = topicNumbers.filter(
      (value): value is number => Number.isInteger(value),
    );

    if (normalizedTopicNumbers.length !== rule.total) {
      const categoryLabel =
        category === ExamCategory.CO_SO ? 'Cơ sở' : 'Chuyên môn';
      throw new BadRequestException(
        `Bộ đề trắc nghiệm ${categoryLabel} phải chứa đúng ${rule.total} câu hỏi (hiện tại: ${normalizedTopicNumbers.length}).`,
      );
    }

    const allowedTopicSet = new Set(rule.allowedTopics);
    const invalidTopic = normalizedTopicNumbers.find(
      (topicNumber) => !allowedTopicSet.has(topicNumber),
    );
    if (invalidTopic) {
      throw new BadRequestException(
        `Danh sách câu hỏi có chuyên đề ${invalidTopic} không phù hợp với danh mục ${category}.`,
      );
    }

    const topicCountMap = this.buildTopicCountMap(normalizedTopicNumbers);
    for (const validationRule of rule.validationRules) {
      if (validationRule.type === 'min_per_topic') {
        this.validateMinPerTopic(
          topicCountMap,
          validationRule.topics,
          validationRule.min,
        );
      }

      if (validationRule.type === 'min_total_in_topics') {
        this.validateMinTotalInTopics(
          topicCountMap,
          validationRule.topics,
          validationRule.min,
        );
      }

      if (validationRule.type === 'exact_count_per_topic') {
        this.validateExactCountPerTopic(
          topicCountMap,
          validationRule.topicCounts,
        );
      }
    }
  }

  /**
   * Tóm tắt phân bổ chuyên đề để trả về cho admin khi random đề.
   */
  summarizeTopicDistribution(topicNumbers: number[]): Record<string, number> {
    const topicCountMap = this.buildTopicCountMap(topicNumbers);
    const result: Record<string, number> = {};
    for (const [topicNumber, count] of topicCountMap.entries()) {
      result[String(topicNumber)] = count;
    }
    return result;
  }

  private buildTopicCountMap(topicNumbers: number[]): Map<number, number> {
    const topicCountMap = new Map<number, number>();
    for (const topicNumber of topicNumbers) {
      topicCountMap.set(topicNumber, (topicCountMap.get(topicNumber) || 0) + 1);
    }
    return topicCountMap;
  }

  private validateMinPerTopic(
    topicCountMap: Map<number, number>,
    topics: readonly number[],
    min: number,
  ): void {
    for (const topicNumber of topics) {
      const currentCount = topicCountMap.get(topicNumber) || 0;
      if (currentCount < min) {
        throw new BadRequestException(
          `Bộ đề chưa đạt công thức phân bổ: chuyên đề ${topicNumber} cần tối thiểu ${min} câu, hiện có ${currentCount}.`,
        );
      }
    }
  }

  private validateMinTotalInTopics(
    topicCountMap: Map<number, number>,
    topics: readonly number[],
    min: number,
  ): void {
    const currentTotal = topics.reduce(
      (sum, topicNumber) => sum + (topicCountMap.get(topicNumber) || 0),
      0,
    );
    if (currentTotal < min) {
      throw new BadRequestException(
        `Bộ đề chưa đạt công thức phân bổ: nhóm chuyên đề ${topics.join(', ')} cần tối thiểu ${min} câu, hiện có ${currentTotal}.`,
      );
    }
  }

  private validateExactCountPerTopic(
    topicCountMap: Map<number, number>,
    topicCounts: Readonly<Record<number, number>>,
  ): void {
    for (const [rawTopicNumber, expectedCount] of Object.entries(topicCounts)) {
      const topicNumber = Number(rawTopicNumber);
      const currentCount = topicCountMap.get(topicNumber) || 0;
      if (currentCount !== expectedCount) {
        throw new BadRequestException(
          `Bộ đề chưa đạt công thức phân bổ: chuyên đề ${topicNumber} cần đúng ${expectedCount} câu, hiện có ${currentCount}.`,
        );
      }
    }
  }
}
