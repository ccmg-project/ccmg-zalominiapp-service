import { registerAs } from '@nestjs/config';
import { parseBoolean, parseInteger, trimEnv } from './env.util';

/**
 * Cấu hình job nền dùng chung cho các module có thao tác bulk, polling và đồng bộ lịch.
 */
export function resolveJobsConfig() {
  return {
    bulkAction: {
      // Thời gian giữ kết quả job để frontend polling hoặc đọc lại sau khi hoàn tất.
      defaultTtlMs: parseInteger(
        process.env.BULK_ACTION_JOB_TTL_MS,
        60 * 60 * 1000,
      ),
    },
    scheduledStatus: {
      // Cho phép tắt job đồng bộ trạng thái khi cần bảo trì hoặc chạy script dữ liệu thủ công.
      enabled: parseBoolean(process.env.SCHEDULED_STATUS_SYNC_ENABLED, true),

      // Thông báo cần nhịp ngắn hơn vì thường hiển thị realtime trên mini app.
      announcementCron: trimEnv(
        process.env.SCHEDULED_STATUS_ANNOUNCEMENT_CRON,
        '*/10 * * * * *',
      ),

      // Banner và video ads dùng chung nhịp media để giảm số lần quét database.
      mediaCron: trimEnv(
        process.env.SCHEDULED_STATUS_MEDIA_CRON,
        '* * * * *',
      ),
    },
  };
}

export default registerAs('jobs', resolveJobsConfig);
