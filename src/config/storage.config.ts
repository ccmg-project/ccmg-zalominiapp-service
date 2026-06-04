import { registerAs } from '@nestjs/config';
import { parseInteger, trimEnv } from './env.util';

export default registerAs('storage', () => ({
  s3: {
    accessKeyId: trimEnv(process.env.AWS_ACCESS_KEY_ID),
    secretAccessKey: trimEnv(process.env.AWS_SECRET_ACCESS_KEY),
    region: trimEnv(process.env.AWS_REGION, 'ap-southeast-1'),
    bucket: trimEnv(process.env.AWS_S3_BUCKET),
    publicUrlPrefix: trimEnv(
      process.env.S3_PUBLIC_URL_PREFIX || process.env.AWS_S3_CDN_URL,
    ),
    presignedUrlTtl: parseInteger(process.env.S3_PRESIGNED_URL_TTL, 600),
  },
}));
