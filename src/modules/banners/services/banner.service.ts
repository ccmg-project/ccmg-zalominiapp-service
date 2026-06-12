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
import { CreateBannerRequestDto } from '../dto/create-banner.request.dto';
import { QueryBannerRequestDto } from '../dto/query-banner.request.dto';
import { UpdateBannerRequestDto } from '../dto/update-banner.request.dto';
import { BannerRepository } from '../repositories/banner.repository';
import {
  Banner,
  BannerDocument,
  BannerPosition,
  BannerStatus,
} from '../schemas/banner.schema';

@Injectable()
export class BannerService {
  constructor(
    private readonly bannerRepository: BannerRepository,
    private readonly approvalToggle: ApprovalModuleToggleService,
    private readonly approvalRequestService: ApprovalRequestService,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
  ) {}

  /**
   * Tạo banner mới, upload ảnh trước rồi mới ghi database để dữ liệu luôn có imageUrl hợp lệ.
   */
  async createBanner(
    dto: CreateBannerRequestDto,
    file: Express.Multer.File,
    requester?: ApprovalActor,
  ): Promise<BannerDocument | Record<string, unknown>> {
    const data = await this.buildCreateData(dto);
    const imageUrl = await this.uploadBannerImage(file);

    try {
      if (this.shouldQueueApproval()) {
        return await this.approvalRequestService.createRequest({
          module: ChangeModule.BANNER,
          operation: ChangeOperation.CREATE,
          payload: { ...data, imageUrl } as Record<string, unknown>,
          requester: this.requireApprovalActor(requester),
        });
      }

      const banner = await this.bannerRepository.create({ ...data, imageUrl });
      await this.bannerRepository.normalizeOrders();
      return this.getBannerById(banner._id.toString());
    } catch (error) {
      // Ảnh vừa upload chưa được database tham chiếu nên cần dọn ngay khi ghi DB lỗi.
      await this.cleanupStorageUrl(imageUrl, 'ảnh banner mới');
      throw error;
    }
  }

  /**
   * Lấy danh sách banner đang hoạt động cho client.
   */
  async getActiveBanners(position?: BannerPosition): Promise<BannerDocument[]> {
    return this.bannerRepository.findAllActive(position);
  }

  /**
   * Lấy danh sách banner cho màn quản trị.
   */
  async getAllBanners(
    query?: QueryBannerRequestDto,
  ): Promise<BannerDocument[]> {
    return this.bannerRepository.findAll(query);
  }

  /**
   * Lấy chi tiết banner theo id và trả lỗi rõ ràng khi id không hợp lệ hoặc không tồn tại.
   */
  async getBannerById(id: string): Promise<BannerDocument> {
    this.ensureValidObjectId(id, 'ID banner không hợp lệ.');

    const banner = await this.bannerRepository.findById(id);
    if (!banner) {
      throw new NotFoundException('Không tìm thấy banner.');
    }

    return banner;
  }

  /**
   * Kiểm tra tiêu đề bị trùng theo kiểu không phân biệt hoa thường và khoảng trắng.
   */
  async checkDuplicateTitle(
    title: string,
    excludeId?: string,
  ): Promise<{ exists: boolean }> {
    const normalizedTitle = this.normalizeRequiredText(
      title,
      'Thiếu tiêu đề banner.',
    );

    if (excludeId) {
      this.ensureValidObjectId(excludeId, 'ID loại trừ không hợp lệ.');
    }

    const exists = await this.bannerRepository.existsTitle(
      this.createFlexibleRegex(normalizedTitle),
      excludeId,
    );
    return { exists };
  }

  /**
   * Cập nhật banner, cleanup ảnh mới khi DB lỗi và cleanup ảnh cũ sau khi update thành công.
   */
  async updateBanner(
    id: string,
    dto: UpdateBannerRequestDto,
    file?: Express.Multer.File,
    requester?: ApprovalActor,
  ): Promise<BannerDocument | Record<string, unknown>> {
    this.ensureValidObjectId(id, 'ID banner không hợp lệ.');

    const existingBanner = await this.bannerRepository.findById(id);
    if (!existingBanner) {
      throw new NotFoundException('Không tìm thấy banner.');
    }

    const updateData = await this.buildUpdateData(id, dto, existingBanner);
    const uploadedImageUrl = file
      ? await this.uploadBannerImage(file)
      : undefined;

    if (uploadedImageUrl) {
      updateData.imageUrl = uploadedImageUrl;
    } else if (dto.imageUrl !== undefined) {
      updateData.imageUrl = this.normalizeRequiredText(
        dto.imageUrl,
        'URL ảnh banner không được để trống.',
      );
    }

    this.ensureUpdateHasChanges(updateData);

    if (this.shouldQueueApproval()) {
      try {
        return await this.approvalRequestService.createRequest({
          module: ChangeModule.BANNER,
          operation: ChangeOperation.UPDATE,
          targetId: id,
          payload: updateData as Record<string, unknown>,
          requester: this.requireApprovalActor(requester),
        });
      } catch (error) {
        await this.cleanupStorageUrl(uploadedImageUrl, 'ảnh banner mới');
        throw error;
      }
    }

    let updated: BannerDocument | null;
    try {
      updated = await this.bannerRepository.update(id, updateData);
    } catch (error) {
      // Ảnh mới chưa được DB tham chiếu nên cần dọn ngay khi thao tác update thất bại.
      await this.cleanupStorageUrl(uploadedImageUrl, 'ảnh banner mới');
      throw error;
    }

    if (!updated) {
      await this.cleanupStorageUrl(uploadedImageUrl, 'ảnh banner mới');
      throw new NotFoundException('Không tìm thấy banner.');
    }

    if (
      updateData.imageUrl &&
      existingBanner.imageUrl &&
      existingBanner.imageUrl !== updateData.imageUrl
    ) {
      // Ảnh cũ chỉ được dọn sau khi DB đã trỏ sang ảnh mới để tránh mất dữ liệu khi update lỗi.
      await this.cleanupStorageUrl(existingBanner.imageUrl, 'ảnh banner cũ');
    }

    if (updateData.order !== undefined) {
      await this.bannerRepository.normalizeOrders();
      return this.getBannerById(id);
    }

    return updated;
  }

  /**
   * Xóa banner và dọn ảnh S3 sau khi bản ghi đã được xóa khỏi database.
   */
  async deleteBanner(
    id: string,
    requester?: ApprovalActor,
  ): Promise<void | Record<string, unknown>> {
    this.ensureValidObjectId(id, 'ID banner kh?ng h?p l?.');

    if (this.shouldQueueApproval()) {
      await this.getBannerById(id);
      return this.approvalRequestService.createRequest({
        module: ChangeModule.BANNER,
        operation: ChangeOperation.DELETE,
        targetId: id,
        requester: this.requireApprovalActor(requester),
      });
    }

    const deleted = await this.bannerRepository.delete(id);
    if (!deleted) {
      throw new NotFoundException('Kh?ng t?m th?y banner.');
    }

    // Cleanup file l? t?c v? ph?, kh?ng rollback d? li?u khi S3 t?m th?i l?i.
    await this.cleanupStorageUrl(deleted.imageUrl, '?nh banner');
    await this.bannerRepository.normalizeOrders();
  }

  /**
   * Ki?m tra banner c? ?ang b?t lu?ng approval hay kh?ng.
   */
  private shouldQueueApproval(): boolean {
    return this.approvalToggle.isEnabledFor(ChangeModule.BANNER);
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
   * Chuẩn hóa dữ liệu tạo mới theo quy tắc admin BE và đặt marker lịch về null.
   */
  private async buildCreateData(
    dto: CreateBannerRequestDto,
  ): Promise<Partial<Banner>> {
    const title = this.normalizeRequiredText(
      dto.title,
      'Tiêu đề banner không được để trống.',
    );
    await this.ensureNoDuplicateTitle(title);

    const lastOrder = await this.bannerRepository.findLastOrder();
    const startDate = this.normalizeStartDate(dto.startDate, new Date());
    const endDate = this.normalizeOptionalDate(dto.endDate, null);
    this.ensureDateRangeValid(startDate, endDate);

    return {
      title,
      description: this.normalizeRequiredText(
        dto.description,
        'Mô tả banner không được để trống.',
      ),
      linkUrl: this.normalizeRequiredText(
        dto.linkUrl,
        'Đường dẫn banner không được để trống.',
      ),
      status: dto.status ?? BannerStatus.ACTIVE,
      order: this.normalizeOrder(dto.order, Number(lastOrder?.order ?? 0) + 1),
      position: dto.position ?? BannerPosition.HOME,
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
    dto: UpdateBannerRequestDto,
    current: Banner,
  ): Promise<Partial<Banner>> {
    const data: Partial<Banner> = {};

    if (dto.title !== undefined) {
      data.title = this.normalizeRequiredText(
        dto.title,
        'Tiêu đề banner không được để trống.',
      );
      await this.ensureNoDuplicateTitle(data.title, id);
    }
    if (dto.description !== undefined) {
      data.description = this.normalizeRequiredText(
        dto.description,
        'Mô tả banner không được để trống.',
      );
    }
    if (dto.linkUrl !== undefined) {
      data.linkUrl = this.normalizeRequiredText(
        dto.linkUrl,
        'Đường dẫn banner không được để trống.',
      );
    }
    if (dto.status !== undefined) {
      data.status = dto.status;
    }
    if (dto.position !== undefined) {
      data.position = dto.position;
    }
    if (dto.order !== undefined) {
      data.order = this.normalizeOrder(dto.order, null);
    }

    const hasStartDate = Object.prototype.hasOwnProperty.call(dto, 'startDate');
    const hasEndDate = Object.prototype.hasOwnProperty.call(dto, 'endDate');
    if (hasStartDate) {
      data.startDate = this.normalizeStartDate(
        dto.startDate,
        current.startDate ?? new Date(),
      );
    }
    if (hasEndDate) {
      data.endDate = this.normalizeOptionalDate(dto.endDate, null);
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
   * Chặn trùng tiêu đề để dữ liệu quản trị không sinh nhiều banner cùng tên.
   */
  private async ensureNoDuplicateTitle(
    title: string,
    excludeId?: string,
  ): Promise<void> {
    const exists = await this.bannerRepository.existsTitle(
      this.createFlexibleRegex(title),
      excludeId,
    );
    if (exists) {
      throw new ConflictException('Tiêu đề banner đã tồn tại.');
    }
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
   * Chuẩn hóa text bắt buộc và gom khoảng trắng để so sánh/truy vấn ổn định.
   */
  private normalizeRequiredText(value: unknown, message: string): string {
    const text = this.normalizeOptionalText(value);
    if (!text) throw new BadRequestException(message);
    return text;
  }

  /**
   * Chuẩn hóa text tùy chọn theo NFC để tránh lỗi so sánh tiếng Việt có dấu.
   */
  private normalizeOptionalText(value: unknown): string {
    return String(value ?? '')
      .normalize('NFC')
      .trim()
      .replace(/\s+/g, ' ');
  }

  /**
   * Chuẩn hóa startDate, nếu client không truyền thì dùng fallback để giữ hành vi hiển thị hiện tại.
   */
  private normalizeStartDate(value: unknown, fallback: Date): Date {
    if (value === undefined || value === null || value === '') return fallback;
    return this.parseDate(value, 'Ngày bắt đầu banner không hợp lệ.');
  }

  /**
   * Chuẩn hóa endDate, cho phép null để bỏ giới hạn ngày kết thúc.
   */
  private normalizeOptionalDate(
    value: unknown,
    fallback: Date | null,
  ): Date | null {
    if (value === undefined || value === '') return fallback;
    if (value === null) return null;
    return this.parseDate(value, 'Ngày kết thúc banner không hợp lệ.');
  }

  /**
   * Parse Date và trả lỗi nghiệp vụ rõ ràng khi dữ liệu không hợp lệ.
   */
  private parseDate(value: unknown, message: string): Date {
    const date = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException(message);
    }
    return date;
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
  private isDifferentDate(
    oldValue: Date | string | null | undefined,
    nextValue: Date | string | null | undefined,
  ): boolean {
    const oldDate = oldValue ? new Date(oldValue).getTime() : null;
    const nextDate = nextValue ? new Date(nextValue).getTime() : null;
    return oldDate !== nextDate;
  }

  /**
   * Tạo regex so khớp tiêu đề linh hoạt theo khoảng trắng và không phân biệt hoa thường.
   */
  private createFlexibleRegex(value: string): RegExp {
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`^${escaped.replace(/\s+/g, '\\s+')}$`, 'i');
  }

  /**
   * Chặn update rỗng để client nhận lỗi rõ ràng thay vì lưu no-op.
   */
  private ensureUpdateHasChanges(data: Partial<Banner>): void {
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Không có dữ liệu banner cần cập nhật.');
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
