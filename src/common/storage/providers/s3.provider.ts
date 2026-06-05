import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { IStorageService, PresignedUploadResult } from '../storage.interface';

@Injectable()
export class S3Provider implements IStorageService {
  private readonly s3Client: S3Client;
  private readonly bucketName: string;
  private readonly publicUrlPrefix: string;
  private readonly region: string;

  constructor(private readonly configService: ConfigService) {
    // Đọc cấu hình đã được chuẩn hóa tại storage.config để tránh đọc env rải rác.
    this.region =
      this.configService.get<string>('storage.s3.region') || 'ap-southeast-1';
    this.bucketName = this.configService.get<string>('storage.s3.bucket') || '';
    this.publicUrlPrefix =
      this.configService.get<string>('storage.s3.publicUrlPrefix') || '';

    // S3Client được khởi tạo một lần để tái sử dụng kết nối AWS SDK trong provider.
    this.s3Client = new S3Client({
      region: this.region,
      credentials: {
        accessKeyId:
          this.configService.get<string>('storage.s3.accessKeyId') || '',
        secretAccessKey:
          this.configService.get<string>('storage.s3.secretAccessKey') || '',
      },
    });
  }

  /**
   * Upload file dạng Buffer lên S3 và trả về URL public của object.
   */
  async uploadFile(
    buffer: Buffer,
    fileName: string,
    mimeType: string,
  ): Promise<string> {
    this.ensureBucketConfigured();

    const key = this.normalizeKey(fileName);
    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      Body: buffer,
      ContentType: mimeType,
    });

    try {
      await this.s3Client.send(command);

      return this.buildPublicUrl(key);
    } catch (error: unknown) {
      console.error('Lỗi chi tiết từ AWS S3:', error);
      throw new Error(`Lỗi S3: ${this.getErrorMessage(error)}`);
    }
  }

  /**
   * Tạo presigned URL để đọc file từ S3 trong thời gian giới hạn.
   */
  async generatePresignedUrl(
    key: string,
    expiresInSeconds: number = 3600,
  ): Promise<string> {
    this.ensureBucketConfigured();

    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: this.normalizeKey(key),
    });

    try {
      return getSignedUrl(this.s3Client, command, {
        expiresIn: expiresInSeconds,
      });
    } catch (error: unknown) {
      console.error('Không thể tạo S3 presigned URL:', error);
      throw new Error(
        `Lỗi tạo S3 presigned URL: ${this.getErrorMessage(error)}`,
      );
    }
  }

  /**
   * Tạo presigned URL để client upload trực tiếp lên S3.
   */
  async generatePresignedUploadUrl(
    key: string,
    contentType: string,
    expiresInSeconds?: number,
  ): Promise<PresignedUploadResult> {
    this.ensureBucketConfigured();

    // TTL ưu tiên tham số gọi hàm, sau đó dùng cấu hình chung của storage.
    const ttl =
      expiresInSeconds ??
      this.configService.get<number>('storage.s3.presignedUrlTtl') ??
      600;
    const normalizedKey = this.normalizeKey(key);
    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: normalizedKey,
      ContentType: contentType,
    });

    try {
      const presignedPutUrl = await getSignedUrl(this.s3Client, command, {
        expiresIn: ttl,
      });

      // Trả kèm GET URL ngắn hạn để client có thể xem lại file sau khi upload.
      const presignedGetUrl = await this.generatePresignedUrl(
        normalizedKey,
        3600,
      );

      return { presignedPutUrl, key: normalizedKey, presignedGetUrl };
    } catch (error: unknown) {
      console.error('Không thể tạo S3 presigned upload URL:', error);
      throw new Error(
        `Lỗi tạo S3 presigned upload URL: ${this.getErrorMessage(error)}`,
      );
    }
  }

  /**
   * Tạo URL public từ CDN prefix nếu có, nếu không dùng URL public chuẩn của S3.
   */
  buildPublicUrl(key: string): string {
    const normalizedKey = this.normalizeKey(key);
    if (!normalizedKey) return '';

    if (this.publicUrlPrefix) {
      return `${this.publicUrlPrefix.replace(/\/+$/, '')}/${normalizedKey}`;
    }

    this.ensureBucketConfigured();
    return `https://${this.bucketName}.s3.${this.region}.amazonaws.com/${normalizedKey}`;
  }

  /**
   * Trích object key từ URL CDN hoặc S3 để phục vụ xóa file theo URL đang lưu trong DB.
   */
  extractKeyFromUrl(url: string): string {
    const rawUrl = url?.toString().trim();
    if (!rawUrl) return '';

    try {
      const parsedUrl = new URL(rawUrl);
      const key = this.extractKeyFromPathname(parsedUrl.pathname);
      if (!key) return '';

      const cdnHost = this.getConfiguredCdnHost();
      if (cdnHost && parsedUrl.host === cdnHost) return key;
      if (
        this.bucketName &&
        parsedUrl.host.startsWith(`${this.bucketName}.s3.`)
      ) {
        return key;
      }
      if (
        parsedUrl.host.startsWith('s3.') ||
        parsedUrl.host === 's3.amazonaws.com'
      ) {
        return key;
      }

      return '';
    } catch {
      // URL không hợp lệ không được xem là key để tránh xóa nhầm object.
      return '';
    }
  }

  /**
   * Xóa object theo key và bỏ qua an toàn khi key rỗng.
   */
  async deleteFileByKey(key: string): Promise<boolean> {
    const normalizedKey = this.normalizeKey(key);
    if (!normalizedKey) return false;

    this.ensureBucketConfigured();
    await this.s3Client.send(
      new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: normalizedKey,
      }),
    );

    return true;
  }

  /**
   * Xóa object bằng URL public/CDN đang lưu trong database.
   */
  async deleteFileByUrl(url: string): Promise<boolean> {
    const key = this.extractKeyFromUrl(url);
    if (!key) return false;

    return this.deleteFileByKey(key);
  }

  /**
   * Liệt kê toàn bộ object key theo prefix, có phân trang để không bỏ sót file.
   */
  async listKeysByPrefix(prefix: string): Promise<string[]> {
    const normalizedPrefix = this.normalizeKey(prefix);
    if (!normalizedPrefix) return [];

    this.ensureBucketConfigured();
    const keys: string[] = [];
    let continuationToken: string | undefined;

    do {
      const response = await this.s3Client.send(
        new ListObjectsV2Command({
          Bucket: this.bucketName,
          Prefix: normalizedPrefix,
          ContinuationToken: continuationToken,
        }),
      );

      const batchKeys =
        response.Contents?.map((item) =>
          this.normalizeKey(item.Key || ''),
        ).filter((item) => item && !item.endsWith('/')) ?? [];
      keys.push(...batchKeys);
      continuationToken = response.IsTruncated
        ? response.NextContinuationToken
        : undefined;
    } while (continuationToken);

    return keys;
  }

  /**
   * Kiểm tra bucket trước khi gọi AWS để lỗi cấu hình được báo rõ ràng.
   */
  private ensureBucketConfigured(): void {
    if (!this.bucketName) {
      throw new Error('Thiếu cấu hình AWS_S3_BUCKET.');
    }
  }

  /**
   * Chuẩn hóa key S3 để không bị lệch vì slash ở đầu hoặc khoảng trắng.
   */
  private normalizeKey(key: string): string {
    return key?.toString().trim().replace(/^\/+/, '') || '';
  }

  /**
   * Lấy key từ pathname của URL S3/CDN, có xử lý dạng /bucket/key.
   */
  private extractKeyFromPathname(pathname: string): string {
    const key = this.normalizeKey(pathname);
    if (!key) return '';

    const bucketPrefix = `${this.bucketName}/`;
    if (this.bucketName && key.startsWith(bucketPrefix)) {
      return key.slice(bucketPrefix.length);
    }

    return key;
  }

  /**
   * Lấy host CDN đã cấu hình để nhận diện URL public cần xóa.
   */
  private getConfiguredCdnHost(): string {
    if (!this.publicUrlPrefix) return '';

    try {
      return new URL(this.publicUrlPrefix).host;
    } catch {
      return '';
    }
  }

  /**
   * Chuẩn hóa message lỗi để không phụ thuộc kiểu dữ liệu exception.
   */
  private getErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message) return error.message;

    return 'Không thể xử lý file trên S3';
  }
}
