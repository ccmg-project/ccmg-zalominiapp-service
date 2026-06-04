import { registerAs } from '@nestjs/config';
import { parseBoolean, parseInteger, trimEnv } from './env.util';

export default registerAs('app', () => {
  const nodeEnv = trimEnv(process.env.NODE_ENV, 'development');

  return {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    port: parseInteger(process.env.PORT, 8001),
    swaggerEnabled: parseBoolean(
      process.env.SWAGGER_ENABLED,
      nodeEnv !== 'production',
    ),
    jsonBodyLimit: trimEnv(process.env.JSON_BODY_LIMIT, '1mb'),
  };
});
