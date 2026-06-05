import { registerAs } from '@nestjs/config';
import { parseInteger, trimEnv } from './env.util';

export default registerAs('storage', () => ({
  // Nhóm cấu hình lưu trữ file trên AWS S3.
  s3: {
    // Access key dùng để xác thực với AWS.
    accessKeyId: trimEnv(process.env.AWS_ACCESS_KEY_ID),

    // Secret key đi kèm access key, cần giữ trong biến môi trường.
    secretAccessKey: trimEnv(process.env.AWS_SECRET_ACCESS_KEY),

    // Region của S3 bucket. Mặc định dùng Singapore.
    region: trimEnv(process.env.AWS_REGION, 'ap-southeast-1'),

    // Tên S3 bucket dùng để upload/download file.
    bucket: trimEnv(process.env.AWS_S3_BUCKET),

    // Prefix public URL/CDN để tạo link truy cập file public.
    // Ưu tiên S3_PUBLIC_URL_PREFIX, nếu không có thì dùng AWS_S3_CDN_URL.
    publicUrlPrefix: trimEnv(
      process.env.S3_PUBLIC_URL_PREFIX || process.env.AWS_S3_CDN_URL,
    ),

    // Thời gian sống của presigned URL, tính bằng giây.
    // Mặc định 600 giây = 10 phút.
    presignedUrlTtl: parseInteger(process.env.S3_PRESIGNED_URL_TTL, 600),
  },
}));