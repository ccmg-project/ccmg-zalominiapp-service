import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { randomUUID } from 'crypto';
import { Types } from 'mongoose';
import { BulkActionJobStoreService } from '../../../common/jobs/bulk-action-job-store.service';
import { STORAGE_SERVICE } from '../../../common/storage/storage.interface';
import type { IStorageService } from '../../../common/storage/storage.interface';
import { sanitizeId } from '../../../common/utils/text-sanitizer.util';
import { QuestionRepository } from '../repositories/question.repository';
import { QuestionDocument, QuestionLanguage } from '../schemas/question.schema';
import { EverAiTtsProviderService } from './ever-ai-tts-provider.service';
import { QuestionTtsNormalizerService } from './question-tts-normalizer.service';

export const QUESTION_VOICE_JOB_MODULE = 'question_voice';
export const QUESTION_VOICE_JOB_ACTION = 'generate_tts_voice';

type VoiceTargetType = 'question' | 'option';

@Injectable()
export class QuestionVoiceService {
  constructor(
    private readonly questionRepository: QuestionRepository,
    private readonly questionTtsNormalizer: QuestionTtsNormalizerService,
    private readonly everAiTtsProvider: EverAiTtsProviderService,
    private readonly bulkActionJobStore: BulkActionJobStoreService,
    private readonly configService: ConfigService,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
  ) {}

  /**
   * Tạo job TTS chạy nền để request HTTP không bị timeout khi chờ provider xử lý audio.
   */
  startGenerateQuestionVoiceJob(input: {
    text: string;
    voiceCode?: string;
    speedRate?: number;
    questionId?: string;
    targetType?: string;
    optionId?: string;
    requestedBy?: string;
  }) {
    const targetType = this.normalizeTargetType(input.targetType);
    const text = String(input.text ?? '').trim();
    this.validateTextLength(text);

    const metadata = {
      questionId: sanitizeId(input.questionId),
      targetType,
      optionId: sanitizeId(input.optionId),
      requestedBy: sanitizeId(input.requestedBy),
    };
    const job = this.bulkActionJobStore.createJob({
      module: QUESTION_VOICE_JOB_MODULE,
      action: QUESTION_VOICE_JOB_ACTION,
      metadata,
    });

    setImmediate(async () => {
      this.bulkActionJobStore.markRunning(job.jobId);
      try {
        await this.validateTargetIfProvided({
          questionId: metadata.questionId,
          targetType,
          optionId: metadata.optionId,
        });

        const normalizedText =
          await this.questionTtsNormalizer.normalizeForSpeech(text, targetType);
        this.bulkActionJobStore.updateProgress(job.jobId, {
          stage: 'text_normalized',
          processed: 1,
          total: 3,
        });

        const providerResult = await this.everAiTtsProvider.generateSpeech({
          text: normalizedText.expandedText,
          voiceCode: input.voiceCode,
          speedRate: input.speedRate,
          onProgress: (progress) =>
            this.bulkActionJobStore.updateProgress(job.jobId, {
              stage: progress.stage,
              processed: 2,
              total: 3,
              detail: progress.detail,
            }),
        });

        this.bulkActionJobStore.markCompleted(job.jobId, {
          ...metadata,
          provider: 'ever_ai',
          previewAudioUrl: providerResult.audioUrl,
          providerRequestId: providerResult.requestId,
          speedRate: providerResult.speedRate,
          normalizedText,
        });
      } catch (error) {
        this.bulkActionJobStore.markFailed(job.jobId, {
          message:
            error instanceof Error
              ? error.message
              : 'Tạo giọng đọc câu hỏi thất bại.',
        });
      }
    });

    return {
      mode: 'async',
      ...this.bulkActionJobStore.toResponse(job),
    };
  }

  /**
   * Lấy trạng thái job TTS và chặn polling nhầm job của module khác.
   */
  getGenerateQuestionVoiceJobStatus(jobId: string) {
    const job = this.bulkActionJobStore.getJobForAction({
      jobId,
      module: QUESTION_VOICE_JOB_MODULE,
      action: QUESTION_VOICE_JOB_ACTION,
    });
    return this.bulkActionJobStore.toResponse(job);
  }

  /**
   * Commit audio preview từ provider sang S3, trả về audioKey để FE lưu vào payload câu hỏi.
   */
  async commitQuestionVoiceFromJob(input: {
    jobId: string;
    questionId: string;
    targetType?: string;
    optionId?: string;
    requestedBy?: string;
  }) {
    const targetType = this.normalizeTargetType(input.targetType);
    const question = await this.validateTargetOrThrow({
      questionId: input.questionId,
      targetType,
      optionId: input.optionId,
    });
    const job = this.bulkActionJobStore.getJobForAction({
      jobId: input.jobId,
      module: QUESTION_VOICE_JOB_MODULE,
      action: QUESTION_VOICE_JOB_ACTION,
    });
    const result = job.result as any;
    if (job.status !== 'completed' || !result?.previewAudioUrl) {
      throw new BadRequestException(
        'Job tạo giọng đọc chưa hoàn tất hoặc không có audio preview.',
      );
    }

    this.ensureJobTargetMatches(result, {
      questionId: input.questionId,
      targetType,
      optionId: input.optionId,
    });

    const committedResult = this.resolveCommittedResult(result, {
      questionId: sanitizeId(question._id),
      targetType,
      optionId: input.optionId,
      jobId: input.jobId,
      requestedBy: input.requestedBy,
    });
    if (committedResult) {
      return committedResult;
    }

    const audioBuffer = await this.downloadAudioBuffer(result.previewAudioUrl);
    const key = this.buildAudioKey({
      questionId: sanitizeId(question._id),
      targetType,
      optionId: input.optionId,
      extension: 'mp3',
    });
    const audioUrl = await this.storageService.uploadFile(
      audioBuffer,
      key,
      'audio/mpeg',
    );

    const response = {
      questionId: sanitizeId(question._id),
      targetType,
      optionId: targetType === 'option' ? sanitizeId(input.optionId) : '',
      audioKey: key,
      audioUrl,
      provider: 'ever_ai',
      jobId: input.jobId,
      requestedBy: sanitizeId(input.requestedBy),
    };

    // Lưu kết quả commit vào job để lần commit sau trả lại key cũ, không upload S3 lặp.
    this.bulkActionJobStore.updateResult(input.jobId, {
      ...result,
      ...response,
      committedAt: new Date().toISOString(),
    });

    return response;
  }

  /**
   * Upload audio thủ công lên S3, dùng khi admin muốn thay voice TTS bằng file riêng.
   */
  async uploadQuestionVoiceFile(input: {
    questionId: string;
    targetType?: string;
    optionId?: string;
    file: Express.Multer.File;
    requestedBy?: string;
  }) {
    if (!input.file?.buffer?.length) {
      throw new BadRequestException('Vui lòng chọn file audio để tải lên.');
    }

    const targetType = this.normalizeTargetType(input.targetType);
    const question = await this.validateTargetOrThrow({
      questionId: input.questionId,
      targetType,
      optionId: input.optionId,
    });
    const extension = this.resolveFileExtension(input.file.originalname);
    const key = this.buildAudioKey({
      questionId: sanitizeId(question._id),
      targetType,
      optionId: input.optionId,
      extension,
    });
    const audioUrl = await this.storageService.uploadFile(
      input.file.buffer,
      key,
      input.file.mimetype || 'audio/mpeg',
    );

    return {
      questionId: sanitizeId(question._id),
      targetType,
      optionId: targetType === 'option' ? sanitizeId(input.optionId) : '',
      audioKey: key,
      audioUrl,
      provider: 'manual_upload',
      requestedBy: sanitizeId(input.requestedBy),
    };
  }

  private async validateTargetIfProvided(input: {
    questionId?: string;
    targetType: VoiceTargetType;
    optionId?: string;
    required?: boolean;
  }): Promise<QuestionDocument | null> {
    const questionId = sanitizeId(input.questionId);
    if (!questionId && !input.required) return null;
    if (!Types.ObjectId.isValid(questionId)) {
      throw new BadRequestException('ID câu hỏi không hợp lệ.');
    }

    const question = await this.questionRepository.findById(questionId);
    if (!question) {
      throw new NotFoundException('Không tìm thấy câu hỏi.');
    }

    if (input.targetType === 'option') {
      const optionId = sanitizeId(input.optionId);
      if (!Types.ObjectId.isValid(optionId)) {
        throw new BadRequestException('ID đáp án không hợp lệ.');
      }
      const viTrans = question.translations?.get(QuestionLanguage.VI);
      const hasOption = (viTrans?.answers || []).some((option: any) =>
        [sanitizeId(option?._id), sanitizeId(option?.id)].includes(optionId),
      );
      if (!hasOption) {
        throw new NotFoundException('Không tìm thấy đáp án trong câu hỏi.');
      }
    }

    return question;
  }

  private async validateTargetOrThrow(input: {
    questionId?: string;
    targetType: VoiceTargetType;
    optionId?: string;
  }): Promise<QuestionDocument> {
    const question = await this.validateTargetIfProvided({
      ...input,
      required: true,
    });
    if (!question) {
      throw new NotFoundException('Không tìm thấy câu hỏi.');
    }
    return question;
  }

  private ensureJobTargetMatches(
    jobResult: any,
    input: {
      questionId: string;
      targetType: VoiceTargetType;
      optionId?: string;
    },
  ): void {
    const jobQuestionId = sanitizeId(jobResult?.questionId);
    const requestQuestionId = sanitizeId(input.questionId);
    const jobOptionId = sanitizeId(jobResult?.optionId);
    const requestOptionId = sanitizeId(input.optionId);

    if (jobQuestionId && jobQuestionId !== requestQuestionId) {
      throw new BadRequestException(
        'Job TTS không thuộc câu hỏi đang yêu cầu commit.',
      );
    }
    if (jobResult?.targetType !== input.targetType) {
      throw new BadRequestException(
        'Job TTS không đúng loại target cần commit.',
      );
    }
    if (input.targetType === 'option' && jobOptionId !== requestOptionId) {
      throw new BadRequestException('Job TTS không thuộc đáp án đang yêu cầu.');
    }
  }

  private resolveCommittedResult(
    jobResult: any,
    input: {
      questionId: string;
      targetType: VoiceTargetType;
      optionId?: string;
      jobId: string;
      requestedBy?: string;
    },
  ) {
    const committedAudioKey = sanitizeId(jobResult?.audioKey);
    if (!committedAudioKey) return null;

    const committedQuestionId = sanitizeId(jobResult?.questionId);
    const committedTargetType = this.normalizeTargetType(jobResult?.targetType);
    const committedOptionId = sanitizeId(jobResult?.optionId);
    const requestedOptionId = sanitizeId(input.optionId);
    const isSameTarget =
      committedQuestionId === input.questionId &&
      committedTargetType === input.targetType &&
      (input.targetType === 'question' ||
        committedOptionId === requestedOptionId);

    if (!isSameTarget) return null;

    return {
      questionId: input.questionId,
      targetType: input.targetType,
      optionId: input.targetType === 'option' ? requestedOptionId : '',
      audioKey: committedAudioKey,
      audioUrl: sanitizeId(jobResult?.audioUrl),
      provider: sanitizeId(jobResult?.provider) || 'ever_ai',
      jobId: input.jobId,
      requestedBy: sanitizeId(input.requestedBy),
    };
  }

  private async downloadAudioBuffer(audioUrl: string): Promise<Buffer> {
    const response = await axios.get<ArrayBuffer>(audioUrl, {
      responseType: 'arraybuffer',
      timeout: 60_000,
    });
    return Buffer.from(response.data);
  }

  private buildAudioKey(input: {
    questionId: string;
    targetType: VoiceTargetType;
    optionId?: string;
    extension: string;
  }): string {
    const safeQuestionId = this.normalizeFileSegment(input.questionId);
    if (input.targetType === 'option') {
      const safeOptionId = this.normalizeFileSegment(input.optionId);
      const optionFileName = `${safeOptionId}-${randomUUID()}.${input.extension}`;
      return `voices/questions/${safeQuestionId}/options/${optionFileName}`;
    }

    const fileName = `${safeQuestionId}-${randomUUID()}.${input.extension}`;
    return `voices/questions/${safeQuestionId}/${fileName}`;
  }

  private normalizeTargetType(value: unknown): VoiceTargetType {
    return String(value ?? '')
      .trim()
      .toLowerCase() === 'option'
      ? 'option'
      : 'question';
  }

  private validateTextLength(text: string): void {
    if (!text) {
      throw new BadRequestException(
        'Nội dung tạo giọng đọc không được để trống.',
      );
    }
    const maxTextLength =
      this.configService.get<number>('tts.everAi.maxTextLength') || 2000;
    if (text.length > maxTextLength) {
      throw new BadRequestException(
        `Nội dung tạo giọng đọc không được vượt quá ${maxTextLength} ký tự.`,
      );
    }
  }

  private resolveFileExtension(fileName: string): string {
    const extension = sanitizeId(fileName).split('.').pop()?.toLowerCase();
    if (['mp3', 'wav', 'm4a', 'aac', 'ogg'].includes(extension || '')) {
      return extension as string;
    }
    return 'mp3';
  }

  private normalizeFileSegment(value: unknown): string {
    return sanitizeId(value)
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 120);
  }
}
