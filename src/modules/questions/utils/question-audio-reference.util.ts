import { Model } from 'mongoose';
import { sanitizeId } from '../../../common/utils/text-sanitizer.util';
import { ExamHistoryDocument } from '../../exams/schemas/exam-history.schema';

const QUESTION_AUDIO_SNAPSHOT_FIELDS = [
  'answers.questionSnapshot.audioKey',
  'answers.questionSnapshot.options.audioKey',
];

const normalizeAudioKeys = (audioKeys: string[]): string[] => (
  Array.from(
    new Set(
      audioKeys
        .map((key) => sanitizeId(key).replace(/^\/+/, ''))
        .filter(Boolean),
    ),
  )
);

const collectMatchedAudioKeysFromAnswer = (
  answer: any,
  candidateKeySet: Set<string>,
  result: Set<string>,
) => {
  const questionAudioKey = sanitizeId(answer?.questionSnapshot?.audioKey).replace(
    /^\/+/,
    '',
  );
  if (candidateKeySet.has(questionAudioKey)) {
    result.add(questionAudioKey);
  }

  for (const option of answer?.questionSnapshot?.options || []) {
    const optionAudioKey = sanitizeId(option?.audioKey).replace(/^\/+/, '');
    if (candidateKeySet.has(optionAudioKey)) {
      result.add(optionAudioKey);
    }
  }
};

/**
 * Tìm audio key vẫn còn được snapshot lịch sử thi tham chiếu.
 * Query luôn chạy theo danh sách key cần kiểm tra để không quét toàn bộ examHistory.
 */
export const findExamHistoryReferencedAudioKeys = async (
  examHistoryModel: Model<ExamHistoryDocument>,
  candidateKeys: string[],
): Promise<Set<string>> => {
  const normalizedKeys = normalizeAudioKeys(candidateKeys);
  const referencedKeys = new Set<string>();
  if (!normalizedKeys.length) return referencedKeys;

  const candidateKeySet = new Set(normalizedKeys);
  const histories = await examHistoryModel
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
      collectMatchedAudioKeysFromAnswer(answer, candidateKeySet, referencedKeys);
    }
  }

  return referencedKeys;
};
