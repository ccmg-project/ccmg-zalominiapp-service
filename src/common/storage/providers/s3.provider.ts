import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { IStorageService, PresignedUploadResult } from '../storage.interface';

@Injectable()
export class S3Provider implements IStorageService {
  private readonly s3Client: S3Client;
  private readonly bucketName: string;
  private readonly publicUrlPrefix: string;

  constructor(private readonly configService: ConfigService) {
    this.s3Client = new S3Client({
      region: this.configService.get<string>('AWS_REGION') || 'ap-southeast-1',
      credentials: {
        accessKeyId: this.configService.get<string>('AWS_ACCESS_KEY_ID') || '',
        secretAccessKey:
          this.configService.get<string>('AWS_SECRET_ACCESS_KEY') || '',
      },
    });
    this.bucketName = this.configService.get<string>('AWS_S3_BUCKET') || '';
    this.publicUrlPrefix =
      this.configService.get<string>('S3_PUBLIC_URL_PREFIX') || '';
  }

  /**
   * Upload một file (dạng Buffer) lên S3
   */
  async uploadFile(
    buffer: Buffer,
    fileName: string,
    mimeType: string,
  ): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: fileName,
      Body: buffer,
      ContentType: mimeType,
    });

    try {
      await this.s3Client.send(command);
      // Trả về URL. Nếu dùng CloudFront hoặc domain riêng thì config S3_PUBLIC_URL_PREFIX
      return `${this.publicUrlPrefix}/${fileName}`;
    } catch (error: any) {
      console.error('❌ Lỗi chi tiết từ AWS S3:', error);
      throw new Error(`Lỗi S3: ${error.message || 'Không thể upload file'}`);
    }
  }

  /**
   * Tạo presigned URL để đọc (GET) một file từ S3 — URL có thời hạn
   * Dùng khi client cần hiển thị/phát file không qua CDN
   */
  async generatePresignedUrl(
    key: string,
    expiresInSeconds: number = 3600,  
  ): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });

    try {
      return getSignedUrl(this.s3Client, command, {
        expiresIn: expiresInSeconds,
      });
    } catch (error: any) {
      console.error('Failed to generate S3 presigned URL:', error);
      throw new Error(
        `S3 presigned URL error: ${error.message || 'Cannot generate URL'}`,
      );
    }
  }

  /**
   * Tạo presigned URL để Client upload file thẳng vào S3
   * Trả về key để lưu vào DB — không dùng CDN
   */
  async generatePresignedUploadUrl(
    key: string,
    contentType: string,
    expiresInSeconds?: number,
  ): Promise<PresignedUploadResult> {
    // Determine TTL: use provided value or fallback to env var (default 600 seconds)
    const ttl = expiresInSeconds ?? Number(this.configService.get<string>('S3_PRESIGNED_URL_TTL')) ?? 600;
    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ContentType: contentType,
    });

    try {
      const presignedPutUrl = await getSignedUrl(this.s3Client, command, {
        expiresIn: ttl,
      });

      // Ký sẵn luôn cả GET URL có hiệu lực trong 1 giờ (3600s)
      const presignedGetUrl = await this.generatePresignedUrl(key, 3600);

      return { presignedPutUrl, key, presignedGetUrl };
    } catch (error: any) {
      console.error('❌ Failed to generate S3 presigned upload URL:', error);
      throw new Error(
        `S3 presigned upload URL error: ${error.message || 'Cannot generate URL'}`,
      );
    }
  }
}
