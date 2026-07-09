import appConfig from './app.config';
import approvalConfig from './approval.config';
import authConfig from './auth.config';
import corsConfig from './cors.config';
import databaseConfig from './database.config';
import dictionaryConfig from './dictionary.config';
import idempotencyConfig from './idempotency.config';
import jobsConfig from './jobs.config';
import loggerConfig from './logger.config';
import outboxConfig from './outbox.config';
import securityConfig from './security.config';
import storageConfig from './storage.config';
import ttsConfig from './tts.config';

// Gom toàn bộ config namespace để truyền vào ConfigModule.forRoot({ load: appConfigs }).
// Mỗi config được tạo bằng registerAs, ví dụ: app, database, cors, auth...
export const appConfigs = [
  appConfig,
  approvalConfig,
  authConfig,
  corsConfig,
  databaseConfig,
  dictionaryConfig,
  idempotencyConfig,
  jobsConfig,
  loggerConfig,
  outboxConfig,
  securityConfig,
  storageConfig,
  ttsConfig,
];

// Export riêng từng config để module/service khác có thể import trực tiếp khi cần inject theo KEY,
// ví dụ: @Inject(appConfig.KEY) hoặc dùng ConfigType<typeof appConfig>.
export {
  appConfig,
  approvalConfig,
  authConfig,
  corsConfig,
  databaseConfig,
  dictionaryConfig,
  idempotencyConfig,
  jobsConfig,
  loggerConfig,
  outboxConfig,
  securityConfig,
  storageConfig,
  ttsConfig,
};
