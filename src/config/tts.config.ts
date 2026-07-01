import { registerAs } from '@nestjs/config';
import { parseInteger, trimEnv } from './env.util';

const DEFAULT_EVERAI_TTS_BASE_URL = 'https://www.everai.vn/api/v1';

function parseFloatEnv(value: string | undefined, fallback: number): number {
  const parsed = Number.parseFloat(String(value ?? '').trim());
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Gom cấu hình TTS vào một namespace để service không đọc trực tiếp biến môi trường.
 */
export function resolveTtsConfig() {
  return {
    everAi: {
      apiKey: trimEnv(process.env.EVERAI_TTS_API_KEY),
      baseUrl: trimEnv(
        process.env.EVERAI_TTS_BASE_URL,
        DEFAULT_EVERAI_TTS_BASE_URL,
      ).replace(/\/+$/g, ''),
      defaultVoiceCode: trimEnv(process.env.EVERAI_TTS_DEFAULT_VOICE_CODE),
      defaultVoiceCodeEn: trimEnv(process.env.EVERAI_TTS_DEFAULT_VOICE_CODE_EN),
      defaultSpeedRate: parseFloatEnv(
        process.env.EVERAI_TTS_DEFAULT_SPEED_RATE,
        1,
      ),
      pollIntervalMs: parseInteger(
        process.env.EVERAI_TTS_POLL_INTERVAL_MS,
        2000,
      ),
      timeoutMs: parseInteger(process.env.EVERAI_TTS_TIMEOUT_MS, 90_000),
      maxTextLength: parseInteger(process.env.EVERAI_TTS_MAX_TEXT_LENGTH, 2000),
      blankPauseText: trimEnv(
        process.env.EVERAI_TTS_BLANK_PAUSE_TEXT,
        '\\n\\n\\n',
      ),
    },
  };
}

export default registerAs('tts', resolveTtsConfig);
