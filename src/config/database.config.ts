import { registerAs } from '@nestjs/config';
import { trimEnv } from './env.util';

export default registerAs('database', () => ({
  runtime: {
    uri: trimEnv(process.env.MONGODB_URL),
  },
  transfer: {
    sourceUri: trimEnv(process.env.SOURCE_MONGODB_URL),
    targetUri: trimEnv(process.env.TARGET_MONGODB_URL),
  },
  approval: {
    uri: trimEnv(process.env.APPROVAL_MONGODB_URI),
    dbName: trimEnv(process.env.APPROVAL_MONGODB_DB_NAME, 'ccmg_approval'),
    dataDbName: trimEnv(process.env.APPROVAL_DATA_MONGODB_DB_NAME, 'app-ccmg'),
  },
  production: {
    uri: trimEnv(process.env.PRODUCTION_MONGODB_URI),
    dbName: trimEnv(process.env.PRODUCTION_MONGODB_DB_NAME, 'app-ccmg'),
  },
}));
