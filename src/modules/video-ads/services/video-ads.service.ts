import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { extname } from 'path';
import { Types } from 'mongoose';
import { VideoAdRepository } from '../repositories/video-ad.repository';
import { CreateVideoAdRequestDto } from '../dto/create-video-ad.request.dto';
import { UpdateVideoAdRequestDto } from '../dto/update-video-ad.request.dto';
import { QueryVideoAdRequestDto } from '../dto/query-video-ad.request.dto';
import { VideoAdPosition, VideoAdDocument } from '../schemas/video-ad.schema';
import {
  STORAGE_SERVICE,
  type IStorageService,
} from '../../../common/storage/storage.interface';

@Injectable()
export class VideoAdsService {
  constructor(
    private readonly videoAdRepository: VideoAdRepository,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
  ) {}

  /**
   * Tạo video ads mới; video có thể đến từ file upload hoặc URL có sẵn.
   */
  async create(
    dto: CreateVideoAdRequestDto,
    file?: Express.Multer.File,
  ): Promise<VideoAdDocument> {
    const data = this.buildBaseData(dto);
    const uploadedVideoUrl = file ? await this.uploadVideo(file) : undefined;
    const videoUrl = uploadedVideoUrl || dto.videoUrl;

    if (!videoUrl) {
      throw new BadRequestException('Thiếu video quảng cáo.');
    }

    try {
      return await this.videoAdRepository.create({
        ...data,
        videoUrl,
      });
    } catch (error) {
      // Video vừa upload được dọn khi database lỗi để không để lại orphan trên S3.
      await this.cleanupStorageUrl(uploadedVideoUrl, 'video ads mới');
      throw error;
    }
  }

  /**
   * Lấy danh sách video ads cho màn quản trị theo bộ lọc.
   */
  async findAll(query: QueryVideoAdRequestDto): Promise<VideoAdDocument[]> {
    return this.videoAdRepository.findAll(query);
  }

  /**
   * Lấy danh sách video ads đang active cho client.
   */
  async getActive(position?: VideoAdPosition): Promise<VideoAdDocument[]> {
    return this.videoAdRepository.findActive(position);
  }

  /**
   * Lấy chi tiết video ads theo id.
   */
  async findOne(id: string): Promise<VideoAdDocument> {
    this.ensureValidObjectId(id, 'ID video ads không hợp lệ');

    const videoAd = await this.videoAdRepository.findById(id);
    if (!videoAd) {
      throw new NotFoundException('Không tìm thấy video ads');
    }

    return videoAd;
  }

  /**
   * Cập nhật video ads, dọn video mới nếu database lỗi và dọn video cũ sau khi cập nhật thành công.
   */
  async update(
    id: string,
    dto: UpdateVideoAdRequestDto,
    file?: Express.Multer.File,
  ): Promise<VideoAdDocument> {
    this.ensureValidObjectId(id, 'ID video ads không hợp lệ');

    const existingVideoAd = await this.videoAdRepository.findById(id);
    if (!existingVideoAd) {
      throw new NotFoundException('Không tìm thấy video ads');
    }

    const data = this.buildBaseData(dto);
    const uploadedVideoUrl = file ? await this.uploadVideo(file) : undefined;

    if (uploadedVideoUrl) {
      data.videoUrl = uploadedVideoUrl;
    } else if (dto.videoUrl !== undefined) {
      data.videoUrl = dto.videoUrl;
    }

    let updated: VideoAdDocument | null;
    try {
      updated = await this.videoAdRepository.update(id, data);
    } catch (error) {
      // Video mới chưa được database tham chiếu nên cần dọn ngay khi update lỗi.
      await this.cleanupStorageUrl(uploadedVideoUrl, 'video ads mới');
      throw error;
    }

    if (!updated) {
      await this.cleanupStorageUrl(uploadedVideoUrl, 'video ads mới');
      throw new NotFoundException('Không tìm thấy video ads');
    }

    // Video cũ chỉ được xóa sau khi bản ghi đã chuyển sang URL mới.
    if (uploadedVideoUrl && existingVideoAd.videoUrl !== updated.videoUrl) {
      await this.cleanupStorageUrl(existingVideoAd.videoUrl, 'video ads cũ');
    }

    return updated;
  }

  /**
   * Xóa video ads và dọn file S3 liên quan sau khi DB delete thành công.
   */
  async remove(id: string): Promise<VideoAdDocument> {
    this.ensureValidObjectId(id, 'ID video ads không hợp lệ');

    const videoAd = await this.videoAdRepository.delete(id);
    if (!videoAd) {
      throw new NotFoundException('Không tìm thấy video ads');
    }

    // Cleanup file là tác vụ phụ, không làm hỏng kết quả xóa dữ liệu chính.
    await this.cleanupStorageUrl(videoAd.videoUrl, 'video ads');

    return videoAd;
  }

  /**
   * Chuẩn hóa dữ liệu ngày tháng và bỏ các trường media xử lý riêng.
   */
  private buildBaseData(
    dto: CreateVideoAdRequestDto | UpdateVideoAdRequestDto,
  ): Record<string, unknown> {
    const {
      startDate,
      endDate,
      autoStartExecutedAt,
      autoEndExecutedAt,
      videoUrl,
      ...rest
    } = dto;

    return {
      ...rest,
      ...(startDate && { startDate: new Date(startDate) }),
      ...(endDate && { endDate: new Date(endDate) }),
      ...(autoStartExecutedAt && {
        autoStartExecutedAt: new Date(autoStartExecutedAt),
      }),
      ...(autoEndExecutedAt && {
        autoEndExecutedAt: new Date(autoEndExecutedAt),
      }),
    };
  }

  /**
   * Upload video lên S3 với key có UUID để tránh trùng tên file.
   */
  private async uploadVideo(file: Express.Multer.File): Promise<string> {
    const extension = this.resolveFileExtension(file, '.mp4');
    const fileName = `video-ads/video_${randomUUID()}${extension}`;

    return this.storageService.uploadFile(file.buffer, fileName, file.mimetype);
  }

  /**
   * Dọn file trên S3 theo URL public/CDN và chỉ log khi cleanup thất bại.
   */
  private async cleanupStorageUrl(
    url: string | undefined,
    label: string,
  ): Promise<void> {
    if (!url) return;

    try {
      await this.storageService.deleteFileByUrl(url);
    } catch (error: unknown) {
      console.error(`Không thể xóa ${label} trên S3:`, error);
    }
  }

  /**
   * Chuẩn hóa extension từ tên file upload, có fallback khi client gửi tên không hợp lệ.
   */
  private resolveFileExtension(
    file: Express.Multer.File,
    fallback: string,
  ): string {
    const extension = extname(file.originalname || '').toLowerCase();
    return extension && extension.length <= 8 ? extension : fallback;
  }

  /**
   * Kiểm tra ObjectId để trả lỗi rõ ràng trước khi gọi database.
   */
  private ensureValidObjectId(id: string, message: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(message);
    }
  }
}
