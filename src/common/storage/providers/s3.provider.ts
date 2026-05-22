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
   * Tạo presigned URL để đọc một file từ S3 (dùng GetObjectCommand)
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
   * Dùng PutObjectCommand để ký URL upload — không cần AWS key ở Frontend
   */
  async generatePresignedUploadUrl(
    key: string,
    contentType: string,
    expiresInSeconds: number = 300,
  ): Promise<PresignedUploadResult> {
    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ContentType: contentType,
    });

    try {
      const presignedPutUrl = await getSignedUrl(this.s3Client, command, {
        expiresIn: expiresInSeconds,
      });

      // Tạo publicUrl dựa trên CDN prefix
      const publicUrl = `${this.publicUrlPrefix}/${key}`

      return { presignedPutUrl, publicUrl };
    } catch (error: any) {
      console.error('❌ Failed to generate S3 presigned upload URL:', error);
      throw new Error(
        `S3 presigned upload URL error: ${error.message || 'Cannot generate URL'}`,
      );
    }
  }
}
