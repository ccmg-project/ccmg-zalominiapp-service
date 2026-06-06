import { registerAs } from '@nestjs/config';
import { parseInteger, trimEnv } from './env.util';

const BYTES_PER_MB = 1024 * 1024;

/**
 * Đọc dung lượng upload theo đơn vị MB để .env dễ cấu hình và dễ kiểm tra.
 */
function parseMegabytes(value: string | undefined, fallbackMb: number): number {
  return parseInteger(value, fallbackMb) * BYTES_PER_MB;
}

/**
 * Chuẩn hóa cấu hình storage để S3 provider và upload controller dùng chung một nguồn giá trị.
 */
export function resolveStorageConfig() {
  return {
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

    // Giới hạn dung lượng upload, tách khỏi controller để dễ chỉnh theo từng môi trường.
    uploadLimits: {
      // Ảnh banner thường dùng cho web/app nên giữ giới hạn vừa đủ để tránh tốn bộ nhớ.
      bannerImageMaxSize: parseMegabytes(
        process.env.BANNER_IMAGE_MAX_SIZE_MB,
        10,
      ),

      // Ảnh editor có thể cần dung lượng lớn hơn do ảnh nội dung/question.
      editorImageMaxSize: parseMegabytes(
        process.env.EDITOR_IMAGE_MAX_SIZE_MB,
        20,
      ),

      // Video quảng cáo có dung lượng lớn hơn ảnh, cấu hình riêng để không ảnh hưởng upload khác.
      videoAdMaxSize: parseMegabytes(process.env.VIDEO_AD_MAX_SIZE_MB, 200),

      // File import từ điển có thể là Excel/CSV nên tách giới hạn khỏi upload ảnh.
      dictionaryImportMaxSize: parseMegabytes(
        process.env.DICTIONARY_IMPORT_MAX_SIZE_MB,
        20,
      ),
    },
  };
}

export default registerAs('storage', resolveStorageConfig);
