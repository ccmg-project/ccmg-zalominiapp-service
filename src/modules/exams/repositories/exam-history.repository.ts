import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { sanitizeId } from 'src/common/utils/text-sanitizer.util';
import {
  ExamHistory,
  ExamHistoryDocument,
} from '../schemas/exam-history.schema';

const QUESTION_AUDIO_SNAPSHOT_FIELDS = [
  'answers.questionSnapshot.audioKey',
  'answers.questionSnapshot.options.audioKey',
];

@Injectable()
export class ExamHistoryRepository {
  constructor(
    @InjectModel(ExamHistory.name)
    private readonly examHistoryModel: Model<ExamHistoryDocument>,
  ) {}

  async create(
    payload: Partial<ExamHistory>,
    options?: { session?: ClientSession },
  ): Promise<ExamHistoryDocument> {
    const history = new this.examHistoryModel(payload);
    await history.save({ session: options?.session });
    return history;
  }

  async findReferencedAudioKeys(candidateKeys: string[]): Promise<Set<string>> {
    const normalizedKeys = this.normalizeAudioKeys(candidateKeys);
    const referencedKeys = new Set<string>();
    if (!normalizedKeys.length) return referencedKeys;

    const candidateKeySet = new Set(normalizedKeys);
    const histories = await this.examHistoryModel
      .find({
        $or: QUESTION_AUDIO_SNAPSHOT_FIELDS.map((field) => ({
          [field]: { $in: normalizedKeys },
        })),
      })
      .select({
        'answers.questionSnapshot.audioKey': 1,
        'answers.questionSnapshot.options.audioKey': 1,
      })
      .lean()
      .exec();

    for (const history of histories as any[]) {
      for (const answer of history?.answers || []) {
        this.collectMatchedAudioKeysFromAnswer(
          answer,
          candidateKeySet,
          referencedKeys,
        );
      }
    }

    return referencedKeys;
  }

  async findQuestionAnswerSnapshots(
    questionIdCandidates: Array<string | Types.ObjectId>,
  ): Promise<any[]> {
    return this.examHistoryModel
      .find({ 'answers.questionId': { $in: questionIdCandidates } })
      .select(
        '_id answers.questionId answers.questionSnapshot answers.questionStatus',
      )
      .lean()
      .exec();
  }

  async bulkWriteQuestionSnapshotUpdates(bulkOps: any[]): Promise<number> {
    if (!bulkOps.length) return 0;
    const result = await this.examHistoryModel.bulkWrite(bulkOps);
    return result.modifiedCount ?? 0;
  }

  private collectMatchedAudioKeysFromAnswer(
    answer: any,
    candidateKeySet: Set<string>,
    result: Set<string>,
  ): void {
    const questionAudioKey = sanitizeId(
      answer?.questionSnapshot?.audioKey,
    ).replace(/^\/+/, '');
    if (candidateKeySet.has(questionAudioKey)) {
      result.add(questionAudioKey);
    }

    for (const option of answer?.questionSnapshot?.options || []) {
      const optionAudioKey = sanitizeId(option?.audioKey).replace(/^\/+/, '');
      if (candidateKeySet.has(optionAudioKey)) {
        result.add(optionAudioKey);
      }
    }
  }

  private normalizeAudioKeys(audioKeys: string[]): string[] {
    return Array.from(
      new Set(
        audioKeys
          .map((key) => sanitizeId(key).replace(/^\/+/, ''))
          .filter(Boolean),
      ),
    );
  }
}
