import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import {
  ChangeModule,
  ChangeOperation,
} from '../../approval/constants/approval.constants';
import { ApprovalActor } from '../../approval/contracts/approval-handler.interface';
import { ApprovalModuleToggleService } from '../../approval/core/approval-module-toggle.service';
import { ApprovalRequestService } from '../../approval/core/approval-request.service';
import { AnnouncementRepository } from '../repositories/announcement.repository';
import {
  Announcement,
  AnnouncementDocument,
  AnnouncementStatus,
} from '../schemas/announcement.schema';
import { CreateAnnouncementRequestDto } from '../dto/request/create-announcement.request.dto';
import { UpdateAnnouncementRequestDto } from '../dto/request/update-announcement.request.dto';
import {
  AnnouncementListStatus,
  QueryAnnouncementRequestDto,
} from '../dto/request/query-announcement.request.dto';
import { ReorderAnnouncementsRequestDto } from '../dto/request/reorder-announcements.request.dto';

@Injectable()
export class AnnouncementService {
  constructor(
    private readonly announcementRepository: AnnouncementRepository,
    private readonly approvalToggle: ApprovalModuleToggleService,
    private readonly approvalRequestService: ApprovalRequestService,
  ) {}

  /**
   * Lấy danh sách thông báo đang hiệu lực cho client.
   */
  async getActiveAnnouncements(): Promise<AnnouncementDocument[]> {
    return this.announcementRepository.findActiveAnnouncements();
  }

  /**
   * Lấy danh sách thông báo cho màn quản trị, hỗ trợ lọc active/expired/inactive.
   */
  async findAll(
    query: QueryAnnouncementRequestDto,
  ): Promise<AnnouncementDocument[]> {
    const announcements = await this.announcementRepository.findAll();
    return this.filterByListStatus(announcements, query.status);
  }

  /**
   * Lấy chi tiết một thông báo theo id.
   */
  async findOne(id: string): Promise<AnnouncementDocument> {
    this.ensureValidObjectId(id, 'ID thông báo không hợp lệ.');

    const announcement = await this.announcementRepository.findById(id);
    if (!announcement) {
      throw new NotFoundException('Không tìm thấy thông báo.');
    }

    return announcement;
  }

  /**
   * Kiểm tra tiêu đề thông báo đã tồn tại hay chưa.
   */
  async checkDuplicateTitle(
    title: string,
    excludeId?: string,
  ): Promise<{ exists: boolean }> {
    const normalizedTitle = this.normalizeRequiredText(
      title,
      'Thiếu tiêu đề thông báo.',
    );

    if (excludeId) {
      this.ensureValidObjectId(excludeId, 'ID loại trừ không hợp lệ.');
    }

    const exists = await this.announcementRepository.existsTitle(
      this.createFlexibleRegex(normalizedTitle),
      excludeId,
    );
    return { exists };
  }

  /**
   * Tạo thông báo mới với default tương thích admin BE cũ.
   */
  async create(
    dto: CreateAnnouncementRequestDto,
    requester?: ApprovalActor,
  ): Promise<AnnouncementDocument | Record<string, unknown>> {
    const data = await this.buildCreateData(dto);
    if (this.shouldQueueApproval()) {
      return this.approvalRequestService.createRequest({
        module: ChangeModule.ANNOUNCEMENT,
        operation: ChangeOperation.CREATE,
        payload: data as Record<string, unknown>,
        requester: this.requireApprovalActor(requester),
      });
    }

    const announcement = await this.announcementRepository.create(data);

    // Chuẩn hóa order sau khi tạo để dữ liệu cũ bị lệch không làm hở thứ tự.
    await this.announcementRepository.normalizeOrders();
    return this.findOne(announcement._id.toString());
  }

  /**
   * Cập nhật thông báo và reset marker lịch khi đổi startDate/endDate.
   */
  async update(
    id: string,
    dto: UpdateAnnouncementRequestDto,
    requester?: ApprovalActor,
  ): Promise<AnnouncementDocument | Record<string, unknown>> {
    this.ensureValidObjectId(id, 'ID thông báo không hợp lệ.');

    const current = await this.announcementRepository.findById(id);
    if (!current) {
      throw new NotFoundException('Không tìm thấy thông báo.');
    }

    const data = await this.buildUpdateData(id, current, dto);
    this.ensureNonEmptyUpdate(data);

    if (this.shouldQueueApproval()) {
      return this.approvalRequestService.createRequest({
        module: ChangeModule.ANNOUNCEMENT,
        operation: ChangeOperation.UPDATE,
        targetId: id,
        payload: data as Record<string, unknown>,
        requester: this.requireApprovalActor(requester),
      });
    }

    const updated = await this.announcementRepository.update(id, data);
    if (!updated) {
      throw new NotFoundException('Không tìm thấy thông báo.');
    }

    await this.announcementRepository.normalizeOrders();
    return this.findOne(id);
  }

  /**
   * Cập nhật thứ tự hiển thị nhiều thông báo trong một request.
   */
  async reorder(dto: ReorderAnnouncementsRequestDto): Promise<{
    updatedCount: number;
    totalRequested: number;
    normalizedCount: number;
  }> {
    this.ensureNoDuplicateIds(dto.updates.map((item) => item.id));

    const existingDocs = await Promise.all(
      dto.updates.map((item) => this.announcementRepository.findById(item.id)),
    );
    const missingIds = dto.updates
      .filter((_, index) => !existingDocs[index])
      .map((item) => item.id);

    if (missingIds.length > 0) {
      throw new NotFoundException(
        `Không tìm thấy thông báo: ${missingIds.join(', ')}`,
      );
    }

    const updatedCount = await this.announcementRepository.bulkUpdateOrders(
      dto.updates,
    );
    const normalizedResult =
      await this.announcementRepository.normalizeOrders();

    return {
      updatedCount,
      totalRequested: dto.updates.length,
      normalizedCount: normalizedResult.normalizedCount,
    };
  }

  /**
   * Xóa thông báo và chuẩn hóa lại thứ tự hiển thị.
   */
  async remove(
    id: string,
    requester?: ApprovalActor,
  ): Promise<void | Record<string, unknown>> {
    this.ensureValidObjectId(id, 'ID th?ng b?o kh?ng h?p l?.');

    if (this.shouldQueueApproval()) {
      await this.findOne(id);
      return this.approvalRequestService.createRequest({
        module: ChangeModule.ANNOUNCEMENT,
        operation: ChangeOperation.DELETE,
        targetId: id,
        requester: this.requireApprovalActor(requester),
      });
    }

    const deleted = await this.announcementRepository.delete(id);
    if (!deleted) {
      throw new NotFoundException('Kh?ng t?m th?y th?ng b?o.');
    }

    await this.announcementRepository.normalizeOrders();
  }

  /**
   * Chuẩn hóa dữ liệu tạo mới và kiểm tra trùng tiêu đề.
   */
  /**
   * Ki?m tra announcement c? ?ang b?t lu?ng approval hay kh?ng.
   */
  private shouldQueueApproval(): boolean {
    return this.approvalToggle.isEnabledFor(ChangeModule.ANNOUNCEMENT);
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

  private async buildCreateData(
    dto: CreateAnnouncementRequestDto,
  ): Promise<Partial<Announcement>> {
    const title = this.normalizeRequiredText(
      dto.title,
      'Tiêu đề thông báo không được để trống.',
    );
    await this.ensureNoDuplicateTitle(title);

    const lastOrder = await this.announcementRepository.findLastOrder();
    const startDate = this.normalizeDate(dto.startDate, new Date());
    const endDate = this.normalizeDate(dto.endDate, null);
    this.ensureDateRangeValid(startDate, endDate);

    return {
      title,
      targetUrl: this.normalizeOptionalText(dto.targetUrl),
      type: this.normalizeOptionalText(dto.type) || 'info',
      status: dto.status ?? AnnouncementStatus.ACTIVE,
      order: this.normalizeOrder(dto.order, Number(lastOrder?.order ?? 0) + 1),
      startDate,
      endDate,
      autoStartExecutedAt: null,
      autoEndExecutedAt: null,
    };
  }

  /**
   * Chuẩn hóa dữ liệu cập nhật và reset marker auto khi lịch thay đổi.
   */
  private async buildUpdateData(
    id: string,
    current: AnnouncementDocument,
    dto: UpdateAnnouncementRequestDto,
  ): Promise<Partial<Announcement>> {
    const data: Partial<Announcement> = {};

    if (dto.title !== undefined) {
      data.title = this.normalizeRequiredText(
        dto.title,
        'Tiêu đề thông báo không được để trống.',
      );
      await this.ensureNoDuplicateTitle(data.title, id);
    }
    if (dto.targetUrl !== undefined) {
      data.targetUrl = this.normalizeOptionalText(dto.targetUrl);
    }
    if (dto.type !== undefined) {
      data.type = this.normalizeOptionalText(dto.type) || 'info';
    }
    if (dto.status !== undefined) {
      data.status = dto.status;
    }
    if (dto.order !== undefined) {
      data.order = this.normalizeOrder(dto.order, null);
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
   * Lọc danh sách theo trạng thái hiển thị thực tế hoặc trạng thái lưu trong DB.
   */
  private filterByListStatus(
    announcements: AnnouncementDocument[],
    status?: AnnouncementListStatus,
  ): AnnouncementDocument[] {
    if (!status) return announcements;

    const now = new Date();
    if (status === 'active') {
      return announcements.filter((item) => this.isEffectiveActive(item, now));
    }
    if (status === 'expired') {
      return announcements.filter((item) => item.endDate && item.endDate < now);
    }

    return announcements.filter(
      (item) => item.status === AnnouncementStatus.INACTIVE,
    );
  }

  /**
   * Tính trạng thái active thực tế giống virtual effectiveStatus.
   */
  private isEffectiveActive(item: Announcement, now: Date): boolean {
    if (item.status !== AnnouncementStatus.ACTIVE) return false;
    if (item.startDate && now < item.startDate) return false;
    if (item.endDate && now > item.endDate) return false;
    return true;
  }

  /**
   * Đảm bảo tiêu đề không bị trùng theo cách so khớp linh hoạt khoảng trắng.
   */
  private async ensureNoDuplicateTitle(
    title: string,
    excludeId?: string,
  ): Promise<void> {
    const exists = await this.announcementRepository.existsTitle(
      this.createFlexibleRegex(title),
      excludeId,
    );
    if (exists) {
      throw new ConflictException('Tiêu đề thông báo đã tồn tại.');
    }
  }

  /**
   * Chặn danh sách reorder có id trùng để tránh ghi đè thứ tự không xác định.
   */
  private ensureNoDuplicateIds(ids: string[]): void {
    const idSet = new Set(ids);
    if (idSet.size !== ids.length) {
      throw new BadRequestException('Danh sách cập nhật đang có id trùng lặp.');
    }
  }

  /**
   * Chuẩn hóa text bắt buộc, gom khoảng trắng để lưu và so trùng ổn định.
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
  private ensureNonEmptyUpdate(data: Partial<Announcement>): void {
    if (Object.keys(data).length === 0) {
      throw new BadRequestException(
        'Vui lòng nhập ít nhất một trường cần cập nhật.',
      );
    }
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
