import appConfig from './app.config';
import approvalConfig from './approval.config';
import authConfig from './auth.config';
import corsConfig from './cors.config';
import databaseConfig from './database.config';
import loggerConfig from './logger.config';
import securityConfig from './security.config';
import storageConfig from './storage.config';

export const appConfigs = [
  appConfig,
  approvalConfig,
  authConfig,
  corsConfig,
  databaseConfig,
  loggerConfig,
  securityConfig,
  storageConfig,
];

export {
  appConfig,
  approvalConfig,
  authConfig,
  corsConfig,
  databaseConfig,
  loggerConfig,
  securityConfig,
  storageConfig,
};
