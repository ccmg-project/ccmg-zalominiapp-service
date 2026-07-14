import { forwardRef, Inject, Injectable } from '@nestjs/common';
import { Model } from 'mongoose';
import * as fs from 'fs';
import {
  STORAGE_SERVICE,
  type IStorageService,
} from '../../../common/storage/storage.interface';
import { sanitizeId } from '../../../common/utils/text-sanitizer.util';
import { ExamHistoryRepository } from 'src/modules/exams/public-api';
import { QuestionRepository } from '../repositories/question.repository';
import {
  type ExamHistoryAudioProjection,
  findExamHistoryReferencedAudioKeys,
} from '../utils/question-audio-reference.util';
import { QuestionPayloadNormalizerService } from './question-payload-normalizer.service';

type QuestionAudioProjection = Record<string, unknown>;

export interface QuestionAudioCleanupInput {
  beforeQuestion: unknown | null;
  afterQuestion: unknown | null;
  examHistoryModel?: Model<ExamHistoryAudioProjection>;
  questionModels?: Model<QuestionAudioProjection>[];
  protectedKeys?: Iterable<string>;
  orphanPrefixQuestionId?: string;
}

@Injectable()
export class QuestionAudioCleanupService {
  constructor(
    private readonly normalizer: QuestionPayloadNormalizerService,
    @Inject(forwardRef(() => QuestionRepository))
    private readonly questionRepository: QuestionRepository,
    private readonly examHistoryRepository: ExamHistoryRepository,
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

    fs.appendFileSync(
      'cleanup-debug.log',
      `[${new Date().toISOString()}] CLEANUP START\n`,
    );
    fs.appendFileSync(
      'cleanup-debug.log',
      `beforeKeys: ${JSON.stringify([...beforeKeys])}\n`,
    );
    fs.appendFileSync(
      'cleanup-debug.log',
      `afterKeys: ${JSON.stringify([...afterKeys])}\n`,
    );
    fs.appendFileSync(
      'cleanup-debug.log',
      `orphanPrefixQuestionId: ${input.orphanPrefixQuestionId}\n`,
    );
    fs.appendFileSync(
      'cleanup-debug.log',
      `orphanKeys: ${JSON.stringify(orphanKeys)}\n`,
    );
    fs.appendFileSync(
      'cleanup-debug.log',
      `candidateKeys: ${JSON.stringify(candidateKeys)}\n`,
    );

    if (!candidateKeys.length) {
      fs.appendFileSync('cleanup-debug.log', `No candidates, exiting.\n`);
      return { candidateCount: 0, deletedCount: 0, skippedCount: 0 };
    }

    const referencedKeys = await this.findReferencedAudioKeys({
      candidateKeys,
      examHistoryModel: input.examHistoryModel,
      questionModels: input.questionModels,
      protectedKeys: input.protectedKeys || [],
    });
    const keysToDelete = candidateKeys.filter(
      (key) => !referencedKeys.has(key),
    );

    fs.appendFileSync(
      'cleanup-debug.log',
      `referencedKeys: ${JSON.stringify([...referencedKeys])}\n`,
    );
    fs.appendFileSync(
      'cleanup-debug.log',
      `keysToDelete: ${JSON.stringify(keysToDelete)}\n`,
    );

    if (referencedKeys.size > 0) {
      console.info(
        `[CLEANUP_DEBUG] Bỏ qua ${referencedKeys.size} audio key vì vẫn còn được hệ thống tham chiếu:`,
        Array.from(referencedKeys),
      );
    }

    console.info(`[CLEANUP_DEBUG] Keys to delete:`, keysToDelete);

    const deleteResults = await Promise.allSettled(
      keysToDelete.map(async (key) => {
        try {
          await this.storageService.deleteFileByKey(key);
          console.info(`[CLEANUP_SUCCESS] Deleted: ${key}`);
          fs.appendFileSync('cleanup-debug.log', `SUCCESS delete: ${key}\n`);
          return true;
        } catch (error: unknown) {
          console.error(`[CLEANUP_ERROR] Failed to delete: ${key}`, error);
          const message =
            error instanceof Error ? error.message : String(error);
          fs.appendFileSync(
            'cleanup-debug.log',
            `ERROR delete ${key}: ${message}\n`,
          );
          throw error;
        }
      }),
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
    examHistoryModel?: Model<ExamHistoryAudioProjection>;
    questionModels?: Model<QuestionAudioProjection>[];
    protectedKeys: Iterable<string>;
  }): Promise<Set<string>> {
    const referencedKeys = new Set<string>();
    const [historyKeys, questionKeys] = await Promise.all([
      input.examHistoryModel
        ? findExamHistoryReferencedAudioKeys(
            input.examHistoryModel,
            input.candidateKeys,
          )
        : this.examHistoryRepository.findReferencedAudioKeys(
            input.candidateKeys,
          ),
      input.questionModels?.length
        ? this.findQuestionReferencedAudioKeys(
            input.questionModels,
            input.candidateKeys,
          )
        : this.questionRepository.findReferencedAudioKeys(input.candidateKeys),
    ]);

    historyKeys.forEach((key) => referencedKeys.add(key));
    questionKeys.forEach((key) => referencedKeys.add(key));
    this.normalizeKeys([...input.protectedKeys]).forEach((key) =>
      referencedKeys.add(key),
    );

    return referencedKeys;
  }

  private async findQuestionReferencedAudioKeys(
    questionModels: Model<QuestionAudioProjection>[],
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
          .lean<QuestionAudioProjection[]>()
          .exec(),
      ),
    );

    for (const documents of documentsByModel) {
      for (const question of documents) {
        this.normalizer.collectAudioKeys(question).forEach((key) => {
          if (candidateKeySet.has(key)) referencedKeys.add(key);
        });
      }
    }

    return referencedKeys;
  }

  /**
   * Tìm audio key vẫn còn được question hiện tại hoặc question khác sử dụng.
   */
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
      const prefix = `voice2/questions/${normalizedQuestionId}`;
      const keys = await this.storageService.listKeysByPrefix(prefix);
      fs.appendFileSync(
        'cleanup-debug.log',
        `listKeysByPrefix(${prefix}) returned ${keys.length} keys\n`,
      );
      return keys.filter((key) => !keepKeys.has(key));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      fs.appendFileSync(
        'cleanup-debug.log',
        `listKeysByPrefix ERROR: ${message}\n`,
      );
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
