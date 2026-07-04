import { Inject, Injectable } from '@nestjs/common';
import { Model } from 'mongoose';
import {
  STORAGE_SERVICE,
  type IStorageService,
} from '../../../common/storage/storage.interface';
import { sanitizeId } from '../../../common/utils/text-sanitizer.util';
import { ExamHistoryDocument } from '../../exams/schemas/exam-history.schema';
import { QuestionDocument } from '../schemas/question.schema';
import { findExamHistoryReferencedAudioKeys } from '../utils/question-audio-reference.util';
import { QuestionPayloadNormalizerService } from './question-payload-normalizer.service';

export interface QuestionAudioCleanupInput {
  beforeQuestion: any | null;
  afterQuestion: any | null;
  examHistoryModel: Model<ExamHistoryDocument>;
  questionModels?: Model<QuestionDocument>[];
  protectedKeys?: Iterable<string>;
  orphanPrefixQuestionId?: string;
}

@Injectable()
export class QuestionAudioCleanupService {
  constructor(
    private readonly normalizer: QuestionPayloadNormalizerService,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
  ) {}

  /**
   * Dọn audio sau khi question đổi dữ liệu, chỉ xóa key không còn được hệ thống tham chiếu.
   */
  async cleanupAfterQuestionChange(input: QuestionAudioCleanupInput) {
    const beforeKeys = this.normalizer.collectAudioKeys(input.beforeQuestion);
    const afterKeys = this.normalizer.collectAudioKeys(input.afterQuestion);
    const obsoleteKeys = [...beforeKeys].filter((key) => !afterKeys.has(key));
    const orphanKeys = input.orphanPrefixQuestionId
      ? await this.findOrphanQuestionAudioKeys(
          input.orphanPrefixQuestionId,
          afterKeys,
        )
      : [];
    const candidateKeys = this.normalizeKeys([...obsoleteKeys, ...orphanKeys]);
    if (!candidateKeys.length) {
      return { candidateCount: 0, deletedCount: 0, skippedCount: 0 };
    }

    const referencedKeys = await this.findReferencedAudioKeys({
      candidateKeys,
      examHistoryModel: input.examHistoryModel,
      questionModels: input.questionModels || [],
      protectedKeys: input.protectedKeys || [],
    });
    const keysToDelete = candidateKeys.filter(
      (key) => !referencedKeys.has(key),
    );

    if (referencedKeys.size > 0) {
      console.info(
        `Bỏ qua ${referencedKeys.size} audio key vì vẫn còn được hệ thống tham chiếu.`,
      );
    }

    const deleteResults = await Promise.allSettled(
      keysToDelete.map((key) => this.storageService.deleteFileByKey(key)),
    );

    return {
      candidateCount: candidateKeys.length,
      deletedCount: deleteResults.filter(
        (result) => result.status === 'fulfilled' && result.value,
      ).length,
      skippedCount: referencedKeys.size,
    };
  }

  /**
   * Kiểm tra tất cả nguồn tham chiếu quan trọng trước khi xóa object khỏi S3.
   */
  private async findReferencedAudioKeys(input: {
    candidateKeys: string[];
    examHistoryModel: Model<ExamHistoryDocument>;
    questionModels: Model<QuestionDocument>[];
    protectedKeys: Iterable<string>;
  }): Promise<Set<string>> {
    const referencedKeys = new Set<string>();
    const [historyKeys, questionKeys] = await Promise.all([
      findExamHistoryReferencedAudioKeys(
        input.examHistoryModel,
        input.candidateKeys,
      ),
      this.findQuestionReferencedAudioKeys(
        input.questionModels,
        input.candidateKeys,
      ),
    ]);

    historyKeys.forEach((key) => referencedKeys.add(key));
    questionKeys.forEach((key) => referencedKeys.add(key));
    this.normalizeKeys([...input.protectedKeys]).forEach((key) =>
      referencedKeys.add(key),
    );

    return referencedKeys;
  }

  /**
   * Tìm audio key vẫn còn được question hiện tại hoặc question khác sử dụng.
   */
  private async findQuestionReferencedAudioKeys(
    questionModels: Model<QuestionDocument>[],
    candidateKeys: string[],
  ): Promise<Set<string>> {
    const normalizedKeys = this.normalizeKeys(candidateKeys);
    const candidateKeySet = new Set(normalizedKeys);
    const referencedKeys = new Set<string>();
    if (!normalizedKeys.length || !questionModels.length) return referencedKeys;

    const documentsByModel = await Promise.all(
      questionModels.map((model) =>
        model
          .find({
            $or: [
              { audioKey: { $in: normalizedKeys } },
              { 'options.audioKey': { $in: normalizedKeys } },
              { 'translations.vi.audioKey': { $in: normalizedKeys } },
              { 'translations.vi.answers.audioKey': { $in: normalizedKeys } },
              { 'translations.en.audioKey': { $in: normalizedKeys } },
              { 'translations.en.answers.audioKey': { $in: normalizedKeys } },
              { 'translations.th.audioKey': { $in: normalizedKeys } },
              { 'translations.th.answers.audioKey': { $in: normalizedKeys } },
              { 'translations.ko.audioKey': { $in: normalizedKeys } },
              { 'translations.ko.answers.audioKey': { $in: normalizedKeys } },
              { 'translations.zh.audioKey': { $in: normalizedKeys } },
              { 'translations.zh.answers.audioKey': { $in: normalizedKeys } },
            ],
          })
          .select({
            audioKey: 1,
            'options.audioKey': 1,
            translations: 1,
          })
          .lean()
          .exec(),
      ),
    );

    for (const documents of documentsByModel) {
      for (const question of documents as any[]) {
        this.normalizer.collectAudioKeys(question).forEach((key) => {
          if (candidateKeySet.has(key)) referencedKeys.add(key);
        });
      }
    }

    return referencedKeys;
  }

  /**
   * Liệt kê file cùng prefix để dọn các file đã upload nhưng không còn nằm trong question.
   */
  private async findOrphanQuestionAudioKeys(
    questionId: string,
    keepKeys: Set<string>,
  ): Promise<string[]> {
    const normalizedQuestionId = sanitizeId(questionId);
    if (!normalizedQuestionId) return [];

    try {
      const prefix = `voices-mutilang/questions/${normalizedQuestionId}`;
      const keys = await this.storageService.listKeysByPrefix(prefix);
      return keys.filter((key) => !keepKeys.has(key));
    } catch {
      return [];
    }
  }

  /**
   * Chuẩn hóa danh sách key để so khớp nhất quán giữa DB, snapshot và S3.
   */
  private normalizeKeys(keys: Iterable<string>): string[] {
    return Array.from(
      new Set(
        [...keys]
          .map((key) => this.normalizer.normalizeAudioKey(key))
          .filter(Boolean),
      ),
    );
  }
}
