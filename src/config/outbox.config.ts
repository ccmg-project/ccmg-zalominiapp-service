import { registerAs } from '@nestjs/config';
import { parseInteger } from './env.util';

export interface OutboxConfig {
  pollIntervalMs: number;
  maxAttempts: number;
  retentionMs: number;
  pendingAgeAlertMs: number;
}

export function resolveOutboxConfig(): OutboxConfig {
  return {
    pollIntervalMs: parseInteger(process.env.OUTBOX_POLL_INTERVAL_MS, 5 * 1000),
    maxAttempts: parseInteger(process.env.OUTBOX_MAX_ATTEMPTS, 5),
    retentionMs: parseInteger(
      process.env.OUTBOX_RETENTION_MS,
      7 * 24 * 60 * 60 * 1000,
    ),
    pendingAgeAlertMs: parseInteger(
      process.env.OUTBOX_PENDING_AGE_ALERT_MS,
      5 * 60 * 1000,
    ),
  };
}

export default registerAs('outbox', resolveOutboxConfig);
