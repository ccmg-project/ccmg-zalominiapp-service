import {
  BadRequestException,
  ConflictException,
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
import {
  VideoAd,
  VideoAdDocument,
  VideoAdPosition,
  VideoAdStatus,
} from '../schemas/video-ad.schema';
import {
  STORAGE_SERVICE,
  type IStorageService,
} from '../../../common/storage/storage.interface';
import {
  ChangeModule,
  ChangeOperation,
} from '../../approval/constants/approval.constants';
import { ApprovalActor } from '../../approval/contracts/approval-handler.interface';
import { ApprovalModuleToggleService } from '../../approval/core/approval-module-toggle.service';
import { ApprovalRequestService } from '../../approval/core/approval-request.service';

@Injectable()
export class VideoAdsService {
  constructor(
    private readonly videoAdRepository: VideoAdRepository,
    private readonly approvalToggle: ApprovalModuleToggleService,
    private readonly approvalRequestService: ApprovalRequestService,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
  ) {}

  /**
   * Tạo video quảng cáo mới; video có thể đến từ file upload hoặc URL có sẵn.
   */
  async create(
    dto: CreateVideoAdRequestDto,
    file?: Express.Multer.File,
    requester?: ApprovalActor,
  ): Promise<VideoAdDocument | Record<string, unknown>> {
    const data = await this.buildCreateData(dto);
    const uploadedVideoUrl = file ? await this.uploadVideo(file) : undefined;
    const videoUrl =
      uploadedVideoUrl || this.normalizeOptionalText(dto.videoUrl);

    if (!videoUrl) {
      await this.cleanupStorageUrl(uploadedVideoUrl, 'video quảng cáo mới');
      throw new BadRequestException('Thiếu video quảng cáo.');
    }

    try {
      if (this.shouldQueueApproval()) {
        return await this.approvalRequestService.createRequest({
          module: ChangeModule.VIDEO_AD,
          operation: ChangeOperation.CREATE,
          payload: { ...data, videoUrl } as Record<string, unknown>,
          requester: this.requireApprovalActor(requester),
        });
      }

      return await this.videoAdRepository.create({
        ...data,
        videoUrl,
      });
    } catch (error) {
      // File upload được dọn khi database lỗi để tránh sinh orphan trên S3.
      await this.cleanupStorageUrl(uploadedVideoUrl, 'video quảng cáo mới');
      throw error;
    }
  }

  /**
   * Lấy danh sách video quảng cáo cho màn quản trị theo bộ lọc.
   */
  async findAll(query: QueryVideoAdRequestDto): Promise<VideoAdDocument[]> {
    return this.videoAdRepository.findAll(query);
  }

  /**
   * Lấy danh sách video quảng cáo đang hiệu lực cho client.
   */
  async getActive(position?: VideoAdPosition): Promise<VideoAdDocument[]> {
    return this.videoAdRepository.findActive(position);
  }

  /**
   * Lấy chi tiết video quảng cáo theo id.
   */
  async findOne(id: string): Promise<VideoAdDocument> {
    this.ensureValidObjectId(id, 'ID video quảng cáo không hợp lệ.');

    const videoAd = await this.videoAdRepository.findById(id);
    if (!videoAd) {
      throw new NotFoundException('Không tìm thấy video quảng cáo.');
    }

    return videoAd;
  }

  /**
   * Kiểm tra tiêu đề video quảng cáo đã tồn tại hay chưa.
   */
  async checkDuplicateTitle(
    title: string,
    excludeId?: string,
  ): Promise<{ exists: boolean }> {
    const normalizedTitle = this.normalizeRequiredText(
      title,
      'Thiếu tiêu đề video quảng cáo.',
    );

    if (excludeId) {
      this.ensureValidObjectId(excludeId, 'ID loại trừ không hợp lệ.');
    }

    const exists = await this.videoAdRepository.existsTitle(
      this.createFlexibleRegex(normalizedTitle),
      excludeId,
    );
    return { exists };
  }

  /**
   * Cập nhật video quảng cáo, có rollback file mới khi DB lỗi và dọn file cũ sau khi thành công.
   */
  async update(
    id: string,
    dto: UpdateVideoAdRequestDto,
    file?: Express.Multer.File,
    requester?: ApprovalActor,
  ): Promise<VideoAdDocument | Record<string, unknown>> {
    this.ensureValidObjectId(id, 'ID video quảng cáo không hợp lệ.');

    const existingVideoAd = await this.videoAdRepository.findById(id);
    if (!existingVideoAd) {
      throw new NotFoundException('Không tìm thấy video quảng cáo.');
    }

    const data = await this.buildUpdateData(id, existingVideoAd, dto);
    const uploadedVideoUrl = file ? await this.uploadVideo(file) : undefined;

    if (uploadedVideoUrl) {
      data.videoUrl = uploadedVideoUrl;
    } else if (dto.videoUrl !== undefined) {
      data.videoUrl = this.normalizeOptionalText(dto.videoUrl);
    }

    this.ensureNonEmptyUpdate(data, uploadedVideoUrl);

    if (this.shouldQueueApproval()) {
      try {
        return await this.approvalRequestService.createRequest({
          module: ChangeModule.VIDEO_AD,
          operation: ChangeOperation.UPDATE,
          targetId: id,
          payload: data as Record<string, unknown>,
          requester: this.requireApprovalActor(requester),
        });
      } catch (error) {
        await this.cleanupStorageUrl(uploadedVideoUrl, 'video quảng cáo mới');
        throw error;
      }
    }

    let updated: VideoAdDocument | null;
    try {
      updated = await this.videoAdRepository.update(id, data);
    } catch (error) {
      // File mới chưa được DB tham chiếu nên cần dọn ngay khi update lỗi.
      await this.cleanupStorageUrl(uploadedVideoUrl, 'video quảng cáo mới');
      throw error;
    }

    if (!updated) {
      await this.cleanupStorageUrl(uploadedVideoUrl, 'video quảng cáo mới');
      throw new NotFoundException('Không tìm thấy video quảng cáo.');
    }

    // File cũ chỉ xóa sau khi DB đã chuyển sang URL mới để tránh mất dữ liệu khi update lỗi.
    if (uploadedVideoUrl && existingVideoAd.videoUrl !== updated.videoUrl) {
      await this.cleanupStorageUrl(
        existingVideoAd.videoUrl,
        'video quảng cáo cũ',
      );
    }

    return updated;
  }

  /**
   * Xóa video quảng cáo và dọn file S3 liên quan sau khi DB delete thành công.
   */
  async remove(
    id: string,
    requester?: ApprovalActor,
  ): Promise<VideoAdDocument | Record<string, unknown>> {
    this.ensureValidObjectId(id, 'ID video qu?ng c?o kh?ng h?p l?.');

    if (this.shouldQueueApproval()) {
      await this.findOne(id);
      return this.approvalRequestService.createRequest({
        module: ChangeModule.VIDEO_AD,
        operation: ChangeOperation.DELETE,
        targetId: id,
        requester: this.requireApprovalActor(requester),
      });
    }

    const videoAd = await this.videoAdRepository.delete(id);
    if (!videoAd) {
      throw new NotFoundException('Kh?ng t?m th?y video qu?ng c?o.');
    }

    // Cleanup file l? t?c v? ph?, kh?ng rollback d? li?u khi S3 t?m th?i l?i.
    await this.cleanupStorageUrl(videoAd.videoUrl, 'video qu?ng c?o');
    await this.videoAdRepository.normalizeOrders();

    return videoAd;
  }

  /**
   * Ki?m tra video ads c? ?ang b?t lu?ng approval hay kh?ng.
   */
  private shouldQueueApproval(): boolean {
    return this.approvalToggle.isEnabledFor(ChangeModule.VIDEO_AD);
  }

  /**
   * B?t bu?c c? actor ?? audit request approval.
   */
  private requireApprovalActor(requester?: ApprovalActor): ApprovalActor {
    if (!requester) {
      throw new BadRequestException('Thi?u th?ng tin ng??i t?o y?u c?u duy?t.');
    }
    return requester;
  }

  /**
   * Chuẩn hóa dữ liệu tạo mới và áp dụng default tương thích admin BE cũ.
   */
  private async buildCreateData(
    dto: CreateVideoAdRequestDto,
  ): Promise<Partial<VideoAd>> {
    const title = this.normalizeRequiredText(
      dto.title,
      'Tiêu đề video quảng cáo không được để trống.',
    );
    await this.ensureNoDuplicateTitle(title);

    const lastOrder = await this.videoAdRepository.findLastOrder();
    const startDate = this.normalizeDate(dto.startDate, new Date());
    const endDate = this.normalizeDate(dto.endDate, null);
    this.ensureDateRangeValid(startDate, endDate);

    return {
      title,
      description: this.normalizeOptionalText(dto.description),
      linkUrl: this.normalizeOptionalText(dto.linkUrl),
      status: dto.status ?? VideoAdStatus.ACTIVE,
      order: this.normalizeOrder(dto.order, Number(lastOrder?.order ?? 0) + 1),
      position: dto.position ?? VideoAdPosition.HOME,
      startDate,
      endDate,
      autoStartExecutedAt: null,
      autoEndExecutedAt: null,
    };
  }

  /**
   * Chuẩn hóa dữ liệu cập nhật và reset marker khi lịch hiệu lực thay đổi.
   */
  private async buildUpdateData(
    id: string,
    current: VideoAdDocument,
    dto: UpdateVideoAdRequestDto,
  ): Promise<Partial<VideoAd>> {
    const data: Partial<VideoAd> = {};

    if (dto.title !== undefined) {
      data.title = this.normalizeRequiredText(
        dto.title,
        'Tiêu đề video quảng cáo không được để trống.',
      );
      await this.ensureNoDuplicateTitle(data.title, id);
    }

    if (dto.description !== undefined) {
      data.description = this.normalizeOptionalText(dto.description);
    }
    if (dto.linkUrl !== undefined) {
      data.linkUrl = this.normalizeOptionalText(dto.linkUrl);
    }
    if (dto.status !== undefined) {
      data.status = dto.status;
    }
    if (dto.order !== undefined) {
      data.order = this.normalizeOrder(dto.order, null);
    }
    if (dto.position !== undefined) {
      data.position = dto.position;
    }

    const hasStartDate = dto.startDate !== undefined;
    const hasEndDate = dto.endDate !== undefined;
    if (hasStartDate) {
      data.startDate = this.normalizeDate(
        dto.startDate,
        current.startDate ?? new Date(),
      );
    }
    if (hasEndDate) {
      data.endDate = this.normalizeDate(dto.endDate, null);
    }

    const nextStartDate = hasStartDate ? data.startDate : current.startDate;
    const nextEndDate = hasEndDate ? data.endDate : current.endDate;
    this.ensureDateRangeValid(nextStartDate ?? null, nextEndDate ?? null);

    if (
      hasStartDate &&
      this.isDifferentDate(current.startDate, data.startDate)
    ) {
      data.autoStartExecutedAt = null;
    }
    if (hasEndDate && this.isDifferentDate(current.endDate, data.endDate)) {
      data.autoEndExecutedAt = null;
    }

    return data;
  }

  /**
   * Đảm bảo tiêu đề không bị trùng theo cách so khớp linh hoạt khoảng trắng và hoa/thường.
   */
  private async ensureNoDuplicateTitle(
    title: string,
    excludeId?: string,
  ): Promise<void> {
    const exists = await this.videoAdRepository.existsTitle(
      this.createFlexibleRegex(title),
      excludeId,
    );
    if (exists) {
      throw new ConflictException('Tiêu đề video quảng cáo đã tồn tại.');
    }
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
   * Chuẩn hóa text bắt buộc, gom khoảng trắng để so trùng và lưu ổn định.
   */
  private normalizeRequiredText(value: unknown, message: string): string {
    const text = this.normalizeOptionalText(value);
    if (!text) throw new BadRequestException(message);
    return text;
  }

  /**
   * Chuẩn hóa text tùy chọn, trả chuỗi rỗng khi không có giá trị.
   */
  private normalizeOptionalText(value: unknown): string {
    return String(value ?? '')
      .normalize('NFC')
      .trim()
      .replace(/\s+/g, ' ');
  }

  /**
   * Chuẩn hóa ngày, cho phép null/empty dùng fallback.
   */
  private normalizeDate(value: unknown, fallback: Date | null): Date | null {
    if (value === null || value === undefined || value === '') return fallback;
    const parsed = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(parsed.getTime()) ? fallback : parsed;
  }

  /**
   * Kiểm tra khoảng thời gian hiệu lực để endDate luôn sau startDate.
   */
  private ensureDateRangeValid(
    startDate: Date | null,
    endDate: Date | null,
  ): void {
    if (startDate && endDate && endDate.getTime() <= startDate.getTime()) {
      throw new BadRequestException('Ngày kết thúc phải sau ngày bắt đầu.');
    }
  }

  /**
   * Chuẩn hóa order thành số nguyên không âm.
   */
  private normalizeOrder(value: unknown, fallback: number | null): number {
    const parsed = Number.parseInt(String(value), 10);
    if (Number.isInteger(parsed) && parsed >= 0) return parsed;
    if (fallback !== null) return fallback;
    throw new BadRequestException(
      'Thứ tự hiển thị phải là số nguyên từ 0 trở lên.',
    );
  }

  /**
   * So sánh ngày để biết có cần reset marker auto start/end hay không.
   */
  private isDifferentDate(oldValue: unknown, newValue: unknown): boolean {
    const oldDate = this.normalizeDate(oldValue, null);
    const nextDate = this.normalizeDate(newValue, null);
    if (!oldDate && !nextDate) return false;
    if (!oldDate || !nextDate) return true;
    return oldDate.getTime() !== nextDate.getTime();
  }

  /**
   * Tạo regex so trùng tiêu đề linh hoạt khoảng trắng và không phân biệt hoa/thường.
   */
  private createFlexibleRegex(value: string): RegExp {
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`^${escaped.replace(/\s+/g, '\\s+')}$`, 'i');
  }

  /**
   * Chặn update rỗng để client nhận lỗi rõ ràng thay vì lưu no-op.
   */
  private ensureNonEmptyUpdate(
    data: Partial<VideoAd>,
    uploadedVideoUrl?: string,
  ): void {
    if (Object.keys(data).length === 0 && !uploadedVideoUrl) {
      throw new BadRequestException(
        'Vui lòng nhập ít nhất một trường cần cập nhật.',
      );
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
