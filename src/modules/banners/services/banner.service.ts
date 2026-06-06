import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { extname } from 'path';
import { Types } from 'mongoose';
import { BannerRepository } from '../repositories/banner.repository';
import { Banner } from '../schemas/banner.schema';
import {
  CreateBannerRequestDto,
  type BannerPosition,
} from '../dto/create-banner.request.dto';
import { UpdateBannerRequestDto } from '../dto/update-banner.request.dto';
import { QueryBannerRequestDto } from '../dto/query-banner.request.dto';
import {
  STORAGE_SERVICE,
  type IStorageService,
} from '../../../common/storage/storage.interface';

@Injectable()
export class BannerService {
  constructor(
    private readonly bannerRepository: BannerRepository,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
  ) {}

  /**
   * Tạo banner mới, upload ảnh lên S3 trước khi lưu URL vào database.
   */
  async createBanner(
    dto: CreateBannerRequestDto,
    file: Express.Multer.File,
  ): Promise<Banner> {
    const imageUrl = await this.uploadBannerImage(file);
    const {
      startDate,
      endDate,
      autoStartExecutedAt,
      autoEndExecutedAt,
      ...bannerData
    } = dto;
    const dateFields = this.buildDateFields(dto);

    try {
      return await this.bannerRepository.create({
        ...bannerData,
        ...dateFields,
        imageUrl,
      });
    } catch (error) {
      // File vừa upload được dọn khi database lỗi để tránh sinh orphan trên S3.
      await this.cleanupStorageUrl(imageUrl, 'ảnh banner mới');
      throw error;
    }
  }

  /**
   * Lấy danh sách banner đang hoạt động cho client.
   */
  async getActiveBanners(position?: BannerPosition): Promise<Banner[]> {
    return this.bannerRepository.findAllActive(position);
  }

  /**
   * Lấy toàn bộ banner cho màn quản trị.
   */
  async getAllBanners(query?: QueryBannerRequestDto): Promise<Banner[]> {
    return this.bannerRepository.findAll(query);
  }

  /**
   * Lấy chi tiết banner theo id và kiểm tra ObjectId trước khi truy vấn.
   */
  async getBannerById(id: string): Promise<Banner> {
    this.ensureValidObjectId(id, 'ID banner không hợp lệ');

    const banner = await this.bannerRepository.findById(id);
    if (!banner) {
      throw new NotFoundException('Không tìm thấy banner');
    }

    return banner;
  }

  /**
   * Cập nhật banner, dọn ảnh mới nếu database lỗi và dọn ảnh cũ sau khi cập nhật thành công.
   */
  async updateBanner(
    id: string,
    dto: UpdateBannerRequestDto,
    file?: Express.Multer.File,
  ): Promise<Banner> {
    this.ensureValidObjectId(id, 'ID banner không hợp lệ');

    const existingBanner = await this.bannerRepository.findById(id);
    if (!existingBanner) {
      throw new NotFoundException('Không tìm thấy banner');
    }

    const updateData = this.buildUpdateData(dto);
    const uploadedImageUrl = file
      ? await this.uploadBannerImage(file)
      : undefined;
    if (uploadedImageUrl) {
      updateData.imageUrl = uploadedImageUrl;
    }

    let updated: Banner | null;
    try {
      updated = await this.bannerRepository.update(id, updateData);
    } catch (error) {
      // Ảnh mới chưa được database tham chiếu nên cần dọn ngay khi update lỗi.
      await this.cleanupStorageUrl(uploadedImageUrl, 'ảnh banner mới');
      throw error;
    }

    if (!updated) {
      await this.cleanupStorageUrl(uploadedImageUrl, 'ảnh banner mới');
      throw new NotFoundException('Không tìm thấy banner');
    }

    // Ảnh cũ chỉ được dọn sau khi DB đã trỏ sang ảnh mới để tránh mất dữ liệu khi update lỗi.
    if (uploadedImageUrl && existingBanner.imageUrl !== updated.imageUrl) {
      await this.cleanupStorageUrl(existingBanner.imageUrl, 'ảnh banner cũ');
    }

    return updated;
  }

  /**
   * Xóa banner và dọn ảnh S3 sau khi bản ghi đã được xóa khỏi database.
   */
  async deleteBanner(id: string): Promise<void> {
    this.ensureValidObjectId(id, 'ID banner không hợp lệ');

    const deleted = await this.bannerRepository.delete(id);
    if (!deleted) {
      throw new NotFoundException('Không tìm thấy banner');
    }

    // Cleanup file là tác vụ phụ, không rollback dữ liệu khi S3 tạm thời lỗi.
    await this.cleanupStorageUrl(deleted.imageUrl, 'ảnh banner');
  }

  /**
   * Tạo dữ liệu cập nhật đã chuẩn hóa ngày tháng; media được gán riêng để kiểm soát cleanup.
   */
  private buildUpdateData(dto: UpdateBannerRequestDto): Partial<Banner> {
    const {
      startDate,
      endDate,
      autoStartExecutedAt,
      autoEndExecutedAt,
      ...bannerData
    } = dto;
    const dateFields = this.buildDateFields(dto);

    return {
      ...bannerData,
      ...dateFields,
    };
  }

  /**
   * Chuyển các trường ngày từ DTO sang Date để schema lưu đúng kiểu dữ liệu.
   */
  private buildDateFields(
    dto: Pick<
      CreateBannerRequestDto,
      'startDate' | 'endDate' | 'autoStartExecutedAt' | 'autoEndExecutedAt'
    >,
  ): Partial<Banner> {
    return {
      ...(dto.startDate && { startDate: new Date(dto.startDate) }),
      ...(dto.endDate && { endDate: new Date(dto.endDate) }),
      ...(dto.autoStartExecutedAt && {
        autoStartExecutedAt: new Date(dto.autoStartExecutedAt),
      }),
      ...(dto.autoEndExecutedAt && {
        autoEndExecutedAt: new Date(dto.autoEndExecutedAt),
      }),
    };
  }

  /**
   * Upload ảnh banner lên S3 với key có UUID để tránh trùng tên file.
   */
  private async uploadBannerImage(file: Express.Multer.File): Promise<string> {
    const extension = this.resolveFileExtension(file, '.png');
    const fileName = `banners/banner_${randomUUID()}${extension}`;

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
