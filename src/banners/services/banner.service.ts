import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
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
} from '../../common/storage/storage.interface';

@Injectable()
export class BannerService {
  constructor(
    private readonly bannerRepository: BannerRepository,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
  ) {}

  // Tạo banner mới: upload ảnh lên S3 rồi lưu URL vào database
  async createBanner(
    dto: CreateBannerRequestDto,
    file: Express.Multer.File,
  ): Promise<Banner> {
    const imageUrl = await this.uploadBannerImage(file);
    const { startDate, endDate, autoStartExecutedAt, autoEndExecutedAt, ...rest } = dto;
    
    return this.bannerRepository.create({
      ...rest,
      imageUrl,
      startDate: startDate ? new Date(startDate) : undefined,
      endDate: endDate ? new Date(endDate) : undefined,
      autoStartExecutedAt: autoStartExecutedAt ? new Date(autoStartExecutedAt) : undefined,
      autoEndExecutedAt: autoEndExecutedAt ? new Date(autoEndExecutedAt) : undefined,
    });
  }

  // Lấy danh sách banner đang active cho Client (không cần auth)
  async getActiveBanners(position?: BannerPosition): Promise<Banner[]> {
    return this.bannerRepository.findAllActive(position);
  }

  // Lấy tất cả banner cho Admin (bao gồm inactive)
  async getAllBanners(query?: QueryBannerRequestDto): Promise<Banner[]> {
    return this.bannerRepository.findAll(query);
  }

  // Lấy thông tin một banner theo ID
  async getBannerById(id: string): Promise<Banner> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID banner không hợp lệ');
    }
    const banner = await this.bannerRepository.findById(id);
    if (!banner) {
      throw new NotFoundException('Không tìm thấy banner');
    }
    return banner;
  }

  // Cập nhật banner: upload ảnh mới lên S3 nếu có file, rồi cập nhật DB
  async updateBanner(
    id: string,
    dto: UpdateBannerRequestDto,
    file?: Express.Multer.File,
  ): Promise<Banner> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID banner không hợp lệ');
    }

    const { startDate, endDate, autoStartExecutedAt, autoEndExecutedAt, ...rest } = dto;
    const updateData: Partial<Banner> = { ...rest as Partial<Banner> };

    if (startDate) updateData.startDate = new Date(startDate);
    if (endDate) updateData.endDate = new Date(endDate);
    if (autoStartExecutedAt) updateData.autoStartExecutedAt = new Date(autoStartExecutedAt);
    if (autoEndExecutedAt) updateData.autoEndExecutedAt = new Date(autoEndExecutedAt);

    // Nếu có file mới thì upload S3 và ghi đè imageUrl
    if (file) {
      updateData.imageUrl = await this.uploadBannerImage(file);
    }

    const updated = await this.bannerRepository.update(id, updateData);
    if (!updated) {
      throw new NotFoundException('Không tìm thấy banner');
    }
    return updated;
  }

  // Xóa banner theo ID
  async deleteBanner(id: string): Promise<void> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID banner không hợp lệ');
    }
    const deleted = await this.bannerRepository.delete(id);
    if (!deleted) {
      throw new NotFoundException('Không tìm thấy banner');
    }
  }

  // Helper: upload file ảnh lên S3, trả về URL công khai
  private async uploadBannerImage(file: Express.Multer.File): Promise<string> {
    const ext = file.originalname.split('.').pop();
    const fileName = `banners/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    return this.storageService.uploadFile(file.buffer, fileName, file.mimetype);
  }
}
