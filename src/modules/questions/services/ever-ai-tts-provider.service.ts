import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

const TTS_SUCCESS_STATUS = new Set([
  'success',
  'done',
  'completed',
  'complete',
]);
const TTS_FAILED_STATUS = new Set(['failed', 'error', 'canceled', 'cancelled']);

interface EverAiCreateResult {
  requestId: string;
  audioUrl: string;
  voiceCode: string;
  speedRate: number;
}

@Injectable()
export class EverAiTtsProviderService {
  constructor(private readonly configService: ConfigService) {}

  /**
   * Tạo audio bằng EverAI và polling đến khi provider trả URL audio hoàn chỉnh.
   */
  async generateSpeech(input: {
    text: string;
    voiceCode?: string;
    speedRate?: number;
    model?: string;
    language?: string;
    onProgress?: (progress: {
      stage: string;
      detail?: Record<string, unknown>;
    }) => void;
  }) {
    const text = String(input.text ?? '').trim();
    if (!text) {
      throw new BadRequestException(
        'Nội dung văn bản chuyển giọng nói không hợp lệ.',
      );
    }

    const created = await this.createTtsRequest({
      text,
      voiceCode: input.voiceCode,
      speedRate: input.speedRate,
      model: input.model,
      language: input.language,
    });
    if (created.audioUrl) {
      return {
        requestId: created.requestId,
        audioUrl: created.audioUrl,
        speedRate: created.speedRate,
        status: 'done',
      };
    }

    input.onProgress?.({
      stage: 'provider_requested',
      detail: { requestId: created.requestId },
    });

    const startedAt = Date.now();
    const timeoutMs = this.getPositiveNumber('tts.everAi.timeoutMs', 90_000);
    const pollIntervalMs = this.getPositiveNumber(
      'tts.everAi.pollIntervalMs',
      2000,
    );

    while (Date.now() - startedAt < timeoutMs) {
      const detail = await this.getTtsRequestDetail(created.requestId);
      if (detail.audioUrl) {
        return {
          requestId: created.requestId,
          audioUrl: detail.audioUrl,
          speedRate: created.speedRate,
          status: detail.status || 'success',
        };
      }

      if (TTS_SUCCESS_STATUS.has(detail.status)) {
        throw new InternalServerErrorException(
          'Yêu cầu TTS đã hoàn tất nhưng chưa nhận được liên kết audio.',
        );
      }
      if (TTS_FAILED_STATUS.has(detail.status)) {
        throw new InternalServerErrorException(
          'EverAI xử lý TTS thất bại. Vui lòng kiểm tra lại nội dung hoặc giọng đọc.',
        );
      }

      input.onProgress?.({
        stage: 'provider_processing',
        detail: {
          requestId: created.requestId,
          providerStatus: detail.status || 'processing',
        },
      });
      await this.sleep(pollIntervalMs);
    }

    throw new InternalServerErrorException(
      'Quá thời gian chờ dịch vụ TTS phản hồi. Vui lòng thử lại sau.',
    );
  }

  /**
   * Gửi request tạo audio ban đầu, hỗ trợ cả provider trả URL audio ngay lập tức.
   */
  private async createTtsRequest(input: {
    text: string;
    voiceCode?: string;
    speedRate?: number;
    model?: string;
    language?: string;
  }): Promise<EverAiCreateResult> {
    const config = this.getConfig();
    const voiceCode =
      String(input.voiceCode ?? '').trim() || config.defaultVoiceCode;
    const speedRate = this.normalizeSpeedRate(
      input.speedRate,
      config.defaultSpeedRate,
    );

    const response = await axios.post(
      `${config.baseUrl}/tts`,
      {
        input_text: input.text,
        ...(voiceCode ? { voice_code: voiceCode, voice_id: voiceCode } : {}),
        ...(input.model ? { model_version: input.model } : {}),
        ...(input.language
          ? { language: input.language, lang: input.language }
          : {}),
        speed_rate: speedRate,
        pitch_rate: 1.02,
        volume: 93,
      },
      {
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: config.timeoutMs,
      },
    );

    const payload = response.data;
    this.ensureBusinessSuccess(payload);

    const requestId = this.findFirstValueByKeys(payload, [
      'request_id',
      'requestId',
      'requestID',
      'request_uuid',
      'requestUuid',
      'job_id',
      'jobId',
      'jobID',
      'id',
    ]);
    const audioUrl = this.findFirstValueByKeys(payload, [
      'audio_link',
      'audio_url',
      'audioLink',
      'audioUrl',
    ]);

    if (!requestId && !audioUrl) {
      throw new InternalServerErrorException(
        'EverAI không trả về request_id hoặc audio URL hợp lệ.',
      );
    }

    return { requestId, audioUrl, voiceCode, speedRate };
  }

  /**
   * Đọc trạng thái TTS, thử endpoint `/jobs` nếu endpoint `/tts` không hỗ trợ.
   */
  private async getTtsRequestDetail(requestId: string) {
    const config = this.getConfig();
    let payload: any;
    try {
      payload = await this.getProviderPayload(config, requestId, '/tts');
    } catch (error: any) {
      const status = Number(error?.response?.status);
      if (![400, 404, 405].includes(status)) throw error;
      payload = await this.getProviderPayload(config, requestId, '/jobs');
    }

    this.ensureBusinessSuccess(payload);
    return {
      status: this.findFirstValueByKeys(payload, [
        'status',
        'state',
      ]).toLowerCase(),
      audioUrl: this.findFirstValueByKeys(payload, [
        'audio_link',
        'audio_url',
        'audioLink',
        'audioUrl',
      ]),
    };
  }

  private async getProviderPayload(
    config: ReturnType<EverAiTtsProviderService['getConfig']>,
    requestId: string,
    endpointPath: string,
  ) {
    const response = await axios.get(
      `${config.baseUrl}${endpointPath}/${encodeURIComponent(requestId)}`,
      {
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: config.timeoutMs,
      },
    );
    return response.data;
  }

  private getConfig() {
    const apiKey = this.configService.get<string>('tts.everAi.apiKey') || '';
    if (!apiKey) {
      throw new InternalServerErrorException(
        'Thiếu cấu hình EVERAI_TTS_API_KEY cho dịch vụ chuyển văn bản thành giọng nói.',
      );
    }

    return {
      apiKey,
      baseUrl:
        this.configService.get<string>('tts.everAi.baseUrl') ||
        'https://www.everai.vn/api/v1',
      defaultVoiceCode:
        this.configService.get<string>('tts.everAi.defaultVoiceCode') || '',
      defaultSpeedRate: this.getPositiveNumber(
        'tts.everAi.defaultSpeedRate',
        1,
      ),
      timeoutMs: this.getPositiveNumber('tts.everAi.timeoutMs', 90_000),
    };
  }

  private normalizeSpeedRate(value: unknown, fallback: number): number {
    const parsed = Number.parseFloat(String(value ?? '').trim());
    const speedRate = Number.isFinite(parsed) ? parsed : fallback;
    if (speedRate < 0.5 || speedRate > 2) {
      throw new BadRequestException(
        'Tốc độ đọc phải nằm trong khoảng 0.5 - 2.',
      );
    }
    return Number(speedRate.toFixed(2));
  }

  private ensureBusinessSuccess(payload: any): void {
    const message = this.findFirstValueByKeys(payload, [
      'error_message',
      'message',
    ]);
    const failedByCode = Number(payload?.status) === 0;
    const failedByFlag = payload?.success === false;
    const failedByMessage = /\berror|fail|invalid\b/i.test(message);

    if (failedByCode || failedByFlag || failedByMessage) {
      throw new InternalServerErrorException(
        message || 'Dịch vụ TTS trả về lỗi nghiệp vụ.',
      );
    }
  }

  /**
   * Tìm giá trị theo nhiều key, bao gồm cả object lồng nhau do provider có thể đổi format response.
   */
  private findFirstValueByKeys(source: any, candidateKeys: string[]): string {
    const queue = [source];
    const visited = new Set<object>();

    while (queue.length > 0) {
      const current = queue.shift();
      if (!current || typeof current !== 'object' || visited.has(current)) {
        continue;
      }
      visited.add(current);

      for (const key of candidateKeys) {
        const value = current[key];
        if (typeof value === 'string' || typeof value === 'number') {
          const normalized = String(value).trim();
          if (normalized) return normalized;
        }
      }

      for (const child of Object.values(current)) {
        if (child && typeof child === 'object') queue.push(child);
      }
    }

    return '';
  }

  private getPositiveNumber(key: string, fallback: number): number {
    const value = Number(this.configService.get<number>(key));
    return Number.isFinite(value) && value > 0 ? value : fallback;
  }

  private sleep(durationMs: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, durationMs));
  }
}
