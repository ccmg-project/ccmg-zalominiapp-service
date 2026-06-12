import { registerAs } from '@nestjs/config';
import { parseInteger } from './env.util';

/**
 * Cấu hình riêng cho dictionary và TTS abbreviation để tránh rải tham số vận hành trong service.
 */
export function resolveDictionaryConfig() {
  return {
    // Thời gian giữ preview import trong bộ nhớ trước khi người dùng xác nhận lưu.
    importPreviewTtlMs: parseInteger(
      process.env.DICTIONARY_IMPORT_PREVIEW_TTL_MS,
      30 * 60 * 1000,
    ),

    // Số dòng tối thiểu để tự chuyển confirm import sang job nền, giúp tránh timeout HTTP khi dữ liệu lớn.
    importConfirmAsyncThreshold: parseInteger(
      process.env.DICTIONARY_IMPORT_CONFIRM_ASYNC_THRESHOLD,
      200,
    ),

    // Thời gian cache danh sách viết tắt active khi tạo voice liên tiếp.
    ttsAbbreviationCacheTtlMs: parseInteger(
      process.env.TTS_ABBREVIATION_CACHE_TTL_MS,
      60 * 1000,
    ),
  };
}

export default registerAs('dictionary', resolveDictionaryConfig);
