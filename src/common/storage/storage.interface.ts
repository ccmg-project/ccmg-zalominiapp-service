export const STORAGE_SERVICE = Symbol('STORAGE_SERVICE');

export interface IStorageService {
  uploadFile(buffer: Buffer, fileName: string, mimeType: string): Promise<string>;
}
