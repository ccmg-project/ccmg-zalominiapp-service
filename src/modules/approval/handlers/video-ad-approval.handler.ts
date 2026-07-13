import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  STORAGE_SERVICE,
  type IStorageService,
} from '../../../common/storage/storage.interface';
import {
  APPROVAL_PRODUCTION_CONNECTION_NAME,
  ChangeModule,
} from '../constants/approval.constants';
import { ApprovalModuleRegistryService } from '../core/approval-module-registry.service';
import { ApprovalProductionTargetResolverService } from '../core/approval-production-target-resolver.service';
import { ApprovalTargetResolverService } from '../core/approval-target-resolver.service';
import { ChangeTargetMapRepository } from '../repositories/change-target-map.repository';
import {
  VIDEO_AD_MODEL_NAME,
  VideoAdPosition,
  VideoAdStatus,
} from 'src/modules/video-ads/public-api';
import { ScheduledContentApprovalHandler } from './scheduled-content-approval.handler';

@Injectable()
export class VideoAdApprovalHandler extends ScheduledContentApprovalHandler {
  constructor(
    @InjectModel(VIDEO_AD_MODEL_NAME)
    testModel: Model<any>,
    @InjectModel(VIDEO_AD_MODEL_NAME, APPROVAL_PRODUCTION_CONNECTION_NAME)
    productionModel: Model<any>,
    targetMapRepository: ChangeTargetMapRepository,
    targetResolver: ApprovalTargetResolverService,
    productionTargetResolver: ApprovalProductionTargetResolverService,
    registry: ApprovalModuleRegistryService,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
  ) {
    super(
      {
        module: ChangeModule.VIDEO_AD,
        label: 'video quảng cáo',
        titleField: 'title',
        orderDirection: 'desc',
        fields: [
          { name: 'title', requiredOnCreate: true, normalize: 'requiredText' },
          { name: 'description', normalize: 'text', defaultValue: '' },
          {
            name: 'videoUrl',
            requiredOnCreate: true,
            normalize: 'requiredText',
          },
          { name: 'linkUrl', normalize: 'text', defaultValue: '' },
          {
            name: 'status',
            normalize: 'enum',
            enumValues: Object.values(VideoAdStatus),
            defaultValue: VideoAdStatus.ACTIVE,
          },
          {
            name: 'position',
            normalize: 'enum',
            enumValues: Object.values(VideoAdPosition),
            defaultValue: VideoAdPosition.HOME,
          },
          { name: 'order', normalize: 'order' },
          {
            name: 'startDate',
            normalize: 'date',
            defaultValue: () => new Date(),
          },
          { name: 'endDate', normalize: 'date', defaultValue: null },
        ],
      },
      testModel as Model<any>,
      productionModel as Model<any>,
      targetMapRepository,
      targetResolver,
      productionTargetResolver,
      registry,
    );
  }

  /**
   * Dọn video đã stage khi rollback để tránh file mồ côi trên S3.
   */
  protected async cleanupChangedAssetUrls(
    before?: Record<string, unknown> | null,
    after?: Record<string, unknown> | null,
  ): Promise<void> {
    const oldUrl = String(before?.videoUrl || '');
    const nextUrl = String(after?.videoUrl || '');
    if (!nextUrl || nextUrl === oldUrl) return;

    await this.safeDeleteFile(nextUrl, 'video quảng cáo stage');
  }

  /**
   * Dọn video production cũ sau khi apply update đã trỏ sang video mới.
   */
  protected async cleanupReplacedProductionAssetUrls(
    before?: Record<string, unknown> | null,
    after?: Record<string, unknown> | null,
  ): Promise<void> {
    const oldUrl = String(before?.videoUrl || '');
    const nextUrl = String(after?.videoUrl || '');
    if (!oldUrl || oldUrl === nextUrl) return;

    await this.safeDeleteFile(oldUrl, 'video quảng cáo production cũ');
  }

  /**
   * Dọn video production khi bản ghi video ads đã được xóa.
   */
  protected async cleanupRemovedProductionAssetUrls(
    snapshot?: Record<string, unknown> | null,
  ): Promise<void> {
    const videoUrl = String(snapshot?.videoUrl || '');
    if (!videoUrl) return;

    await this.safeDeleteFile(videoUrl, 'video quảng cáo production');
  }

  private async safeDeleteFile(url: string, label: string): Promise<void> {
    try {
      await this.storageService.deleteFileByUrl(url);
    } catch (error) {
      console.error(`Không thể xóa ${label}:`, error);
    }
  }
}
