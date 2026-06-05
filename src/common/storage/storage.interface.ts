export const STORAGE_SERVICE = Symbol('STORAGE_SERVICE');

export interface PresignedUploadResult {
  presignedPutUrl: string;
  key: string;
  presignedGetUrl: string;
}

export interface PresignedDownloadResult {
  presignedGetUrl: string;
}

export interface StoredFileResult {
  key: string;
  url: string;
}

export interface IStorageService {
  /**
   * Upload buffer lên storage và trả về URL public để lưu vào database.
   */
  uploadFile(
    buffer: Buffer,
    fileName: string,
    mimeType: string,
  ): Promise<string>;

  /**
   * Tạo URL đọc file có thời hạn cho các tài nguyên không muốn public trực tiếp.
   */
  generatePresignedUrl(key: string, expiresInSeconds?: number): Promise<string>;

  /**
   * Tạo URL upload trực tiếp từ client lên S3, tránh đẩy file lớn qua backend.
   */
  generatePresignedUploadUrl(
    key: string,
    contentType: string,
    expiresInSeconds?: number,
  ): Promise<PresignedUploadResult>;

  /**
   * Tạo URL public từ object key theo CDN prefix hoặc URL S3 mặc định.
   */
  buildPublicUrl(key: string): string;

  /**
   * Trích object key từ URL CDN/S3 để dùng cho thao tác xóa hoặc dọn file.
   */
  extractKeyFromUrl(url: string): string;

  /**
   * Xóa object theo key, trả về false khi key rỗng để caller bỏ qua an toàn.
   */
  deleteFileByKey(key: string): Promise<boolean>;

  /**
   * Xóa object theo URL public/CDN, dùng khi database đang lưu URL thay vì key.
   */
  deleteFileByUrl(url: string): Promise<boolean>;

  /**
   * Liệt kê object keys theo prefix để phục vụ dọn dữ liệu liên quan.
   */
  listKeysByPrefix(prefix: string): Promise<string[]>;
}
