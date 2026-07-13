import { registerAs } from '@nestjs/config';
import { parseCsv, parseInteger } from './env.util';

export interface IdempotencyConfig {
  ttlMs: number;
  requiredRoutes: string[];
}

export function resolveIdempotencyConfig(): IdempotencyConfig {
  // Exam submit routes affect histories/ranking, so they are protected even when env config is absent.
  const defaultRequiredRoutes = [
    'POST /v1/exams/:examId/submit',
    'POST /v1/custom-exams/submit',
  ];

  return {
    ttlMs: parseInteger(
      process.env.IDEMPOTENCY_KEY_TTL_MS,
      24 * 60 * 60 * 1000,
    ),
    requiredRoutes: [
      ...defaultRequiredRoutes,
      ...parseCsv(process.env.IDEMPOTENCY_REQUIRED_ROUTES),
    ],
  };
}

export default registerAs('idempotency', resolveIdempotencyConfig);
