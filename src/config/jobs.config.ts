import { registerAs } from '@nestjs/config';
import { parseInteger } from './env.util';

/**
 * Cấu hình job nền dùng chung cho các module có thao tác bulk/polling.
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
  };
}

export default registerAs('jobs', resolveJobsConfig);
