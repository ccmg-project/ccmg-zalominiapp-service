export const STORAGE_SERVICE = Symbol('STORAGE_SERVICE');

export interface PresignedUploadResult {
  presignedPutUrl: string;
  publicUrl: string;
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
