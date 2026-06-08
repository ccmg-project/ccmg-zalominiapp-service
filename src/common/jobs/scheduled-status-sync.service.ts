import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { Model } from 'mongoose';
import {
  Announcement,
  AnnouncementDocument,
  AnnouncementStatus,
} from '../../modules/announcements/schemas/announcement.schema';
import {
  Banner,
  BannerDocument,
  BannerStatus,
} from '../../modules/banners/schemas/banner.schema';
import {
  VideoAd,
  VideoAdDocument,
  VideoAdStatus,
} from '../../modules/video-ads/schemas/video-ad.schema';

type ScheduleStatus = 'active' | 'inactive';

type ScheduledDocument = {
  _id: unknown;
  status?: string | null;
  startDate?: Date | null;
  endDate?: Date | null;
  autoStartExecutedAt?: Date | null;
  autoEndExecutedAt?: Date | null;
};

type ScheduleTarget = {
  name: string;
  model: Model<any>;
  activeStatus: ScheduleStatus;
  inactiveStatus: ScheduleStatus;
};

@Injectable()
export class ScheduledStatusSyncService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(ScheduledStatusSyncService.name);
  private isAnnouncementSyncRunning = false;
  private isMediaSyncRunning = false;

  constructor(
    private readonly configService: ConfigService,
    private readonly schedulerRegistry: SchedulerRegistry,
    @InjectModel(Announcement.name)
    private readonly announcementModel: Model<AnnouncementDocument>,
    @InjectModel(Banner.name)
    private readonly bannerModel: Model<BannerDocument>,
    @InjectModel(VideoAd.name)
    private readonly videoAdModel: Model<VideoAdDocument>,
  ) {}

  /**
   * Đăng ký cron bằng SchedulerRegistry để cron expression có thể đọc từ cấu hình runtime.
   */
  onApplicationBootstrap(): void {
    if (!this.configService.get<boolean>('jobs.scheduledStatus.enabled')) {
      this.logger.log('Đã tắt job đồng bộ trạng thái theo lịch.');
      return;
    }

    this.registerCronJob(
      'scheduled-status-announcements',
      this.configService.get<string>('jobs.scheduledStatus.announcementCron') ??
        '*/10 * * * * *',
      () => this.runAnnouncementSyncCycle(),
    );
    this.registerCronJob(
      'scheduled-status-media',
      this.configService.get<string>('jobs.scheduledStatus.mediaCron') ??
        '* * * * *',
      () => this.runMediaSyncCycle(),
    );

    void this.runAnnouncementSyncCycle();
    void this.runMediaSyncCycle();
  }

  /**
   * Dừng các cron được tạo thủ công để ứng dụng shutdown sạch.
   */
  onApplicationShutdown(): void {
    this.stopCronJob('scheduled-status-announcements');
    this.stopCronJob('scheduled-status-media');
  }

  /**
   * Đồng bộ thông báo theo lịch riêng vì thông báo cần phản hồi nhanh hơn media.
   */
  private async runAnnouncementSyncCycle(): Promise<void> {
    if (this.isAnnouncementSyncRunning) return;
    this.isAnnouncementSyncRunning = true;

    try {
      await this.syncCollectionStatus({
        name: 'announcements',
        model: this.announcementModel,
        activeStatus: AnnouncementStatus.ACTIVE,
        inactiveStatus: AnnouncementStatus.INACTIVE,
      });
    } finally {
      this.isAnnouncementSyncRunning = false;
    }
  }

  /**
   * Đồng bộ banner và video ads chung một nhịp để giảm số lần quét database.
   */
  private async runMediaSyncCycle(): Promise<void> {
    if (this.isMediaSyncRunning) return;
    this.isMediaSyncRunning = true;

    try {
      await this.syncCollectionStatus({
        name: 'banners',
        model: this.bannerModel,
        activeStatus: BannerStatus.ACTIVE,
        inactiveStatus: BannerStatus.INACTIVE,
      });
      await this.syncCollectionStatus({
        name: 'video_ads',
        model: this.videoAdModel,
        activeStatus: VideoAdStatus.ACTIVE,
        inactiveStatus: VideoAdStatus.INACTIVE,
      });
    } finally {
      this.isMediaSyncRunning = false;
    }
  }

  /**
   * Quét các bản ghi đã tới mốc startDate/endDate và cập nhật trạng thái bằng bulkWrite.
   */
  private async syncCollectionStatus(target: ScheduleTarget): Promise<void> {
    try {
      const now = new Date();
      const candidates = await target.model
        .find(
          {
            $or: [
              { startDate: { $lte: now } },
              { endDate: { $ne: null, $lte: now } },
            ],
          },
          '_id status startDate endDate autoStartExecutedAt autoEndExecutedAt',
        )
        .lean<ScheduledDocument[]>()
        .exec();

      if (!candidates.length) return;

      const operations = candidates.flatMap((item) => {
        const update = this.buildScheduleUpdate(item, target, now);
        return update
          ? [{ updateOne: { filter: { _id: item._id }, update } }]
          : [];
      });

      if (!operations.length) return;

      const result = await target.model.bulkWrite(operations, {
        ordered: false,
      });
      if (result.modifiedCount > 0) {
        this.logger.log(
          `Đã đồng bộ ${result.modifiedCount} bản ghi ${target.name} theo lịch.`,
        );
      }
    } catch (error: unknown) {
      this.logger.error(
        `Không thể đồng bộ trạng thái theo lịch cho ${target.name}.`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Tạo payload cập nhật; nếu startDate và endDate cùng hợp lệ thì endDate được ưu tiên tắt.
   */
  private buildScheduleUpdate(
    item: ScheduledDocument,
    target: ScheduleTarget,
    now: Date,
  ): { $set: Partial<ScheduledDocument> } | null {
    const setData: Partial<ScheduledDocument> = {};
    let nextStatus = this.resolveCurrentStatus(item.status, target);

    if (this.shouldExecuteStart(item, now)) {
      nextStatus = target.activeStatus;
      setData.autoStartExecutedAt = now;
    }

    if (this.shouldExecuteEnd(item, now)) {
      nextStatus = target.inactiveStatus;
      setData.autoEndExecutedAt = now;
    }

    if (!Object.keys(setData).length) return null;

    if (nextStatus !== this.resolveCurrentStatus(item.status, target)) {
      setData.status = nextStatus;
    }

    return { $set: setData };
  }

  /**
   * Kiểm tra mốc bật tự động, đồng thời tránh chạy lại khi marker đã mới hơn lịch hiện tại.
   */
  private shouldExecuteStart(item: ScheduledDocument, now: Date): boolean {
    const startDate = this.toValidDate(item.startDate);
    if (!startDate || now < startDate) return false;

    const executedAt = this.toValidDate(item.autoStartExecutedAt);
    return !executedAt || executedAt.getTime() < startDate.getTime();
  }

  /**
   * Kiểm tra mốc tắt tự động, đồng thời tránh chạy lại khi marker đã mới hơn lịch hiện tại.
   */
  private shouldExecuteEnd(item: ScheduledDocument, now: Date): boolean {
    const endDate = this.toValidDate(item.endDate);
    if (!endDate || now < endDate) return false;

    const executedAt = this.toValidDate(item.autoEndExecutedAt);
    return !executedAt || executedAt.getTime() < endDate.getTime();
  }

  /**
   * Chuẩn hóa status hiện tại, dữ liệu lạ được xem là inactive để tránh hiển thị nhầm.
   */
  private resolveCurrentStatus(
    value: string | null | undefined,
    target: ScheduleTarget,
  ): ScheduleStatus {
    return value === target.activeStatus
      ? target.activeStatus
      : target.inactiveStatus;
  }

  /**
   * Chuyển giá trị bất kỳ sang Date hợp lệ, trả null nếu dữ liệu rỗng hoặc sai định dạng.
   */
  private toValidDate(value: unknown): Date | null {
    if (!value) return null;

    const date = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  /**
   * Tạo và chạy cron job theo tên cố định để tránh đăng ký trùng khi ứng dụng bootstrap lại.
   */
  private registerCronJob(
    name: string,
    expression: string,
    handler: () => Promise<void>,
  ): void {
    if (this.schedulerRegistry.doesExist('cron', name)) {
      this.schedulerRegistry.deleteCronJob(name);
    }

    const job = new CronJob(expression, () => void handler());
    this.schedulerRegistry.addCronJob(name, job);
    job.start();
    this.logger.log(`Đã đăng ký cron ${name}: ${expression}.`);
  }

  /**
   * Dừng cron nếu còn tồn tại trong registry.
   */
  private stopCronJob(name: string): void {
    if (!this.schedulerRegistry.doesExist('cron', name)) return;

    this.schedulerRegistry.deleteCronJob(name);
  }
}
