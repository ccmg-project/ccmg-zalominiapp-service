import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GetObjectCommand,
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
    // Lưu region để dùng chung cho client và URL public fallback.
    this.region =
      this.configService.get<string>('storage.s3.region') || 'ap-southeast-1';
    this.bucketName = this.configService.get<string>('storage.s3.bucket') || '';
    this.publicUrlPrefix =
      this.configService.get<string>('storage.s3.publicUrlPrefix') || '';

    // Khởi tạo AWS S3 client từ namespace storage đã gom cấu hình.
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

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: fileName,
      Body: buffer,
      ContentType: mimeType,
    });

    try {
      await this.s3Client.send(command);

      return this.buildPublicUrl(fileName);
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
      Key: key,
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
    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ContentType: contentType,
    });

    try {
      const presignedPutUrl = await getSignedUrl(this.s3Client, command, {
        expiresIn: ttl,
      });

      // Trả kèm GET URL ngắn hạn để client có thể xem lại file sau khi upload.
      const presignedGetUrl = await this.generatePresignedUrl(key, 3600);

      return { presignedPutUrl, key, presignedGetUrl };
    } catch (error: unknown) {
      console.error('Không thể tạo S3 presigned upload URL:', error);
      throw new Error(
        `Lỗi tạo S3 presigned upload URL: ${this.getErrorMessage(error)}`,
      );
    }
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
   * Tạo URL public từ CDN prefix nếu có, nếu không dùng URL public chuẩn của S3.
   */
  private buildPublicUrl(key: string): string {
    const normalizedKey = key.replace(/^\/+/, '');

    if (this.publicUrlPrefix) {
      return `${this.publicUrlPrefix.replace(/\/+$/, '')}/${normalizedKey}`;
    }

    return `https://${this.bucketName}.s3.${this.region}.amazonaws.com/${normalizedKey}`;
  }

  /**
   * Chuẩn hóa message lỗi để không phụ thuộc kiểu dữ liệu exception.
   */
  private getErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message) return error.message;

    return 'Không thể xử lý file trên S3';
  }
}
