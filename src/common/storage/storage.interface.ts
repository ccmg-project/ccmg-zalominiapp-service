export const STORAGE_SERVICE = Symbol('STORAGE_SERVICE');

/* Kết quả khi tạo presigned URL để upload — client nhận cả link PUT và link GET dùng ngay */
export interface PresignedUploadResult {
  presignedPutUrl: string; // URL dùng để PUT file lên S3
  key: string;             // S3 key — dùng khi cần lưu DB
  presignedGetUrl: string; // URL dùng để đọc/share trực tiếp (hết hạn sau 1 giờ)
}

/** Kết quả khi tạo presigned URL để đọc file — URL có thời hạn */
export interface PresignedDownloadResult {
  presignedGetUrl: string; // URL tạm thời để client đọc/phát file
}

export interface IStorageService {
  uploadFile(
    buffer: Buffer,
    fileName: string,
    mimeType: string,
  ): Promise<string>;
  generatePresignedUrl(key: string, expiresInSeconds?: number): Promise<string>;
  generatePresignedUploadUrl(
    key: string,
    contentType: string,
    expiresInSeconds?: number,
  ): Promise<PresignedUploadResult>;
}
