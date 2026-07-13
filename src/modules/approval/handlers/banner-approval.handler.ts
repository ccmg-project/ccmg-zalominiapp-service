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
  BANNER_MODEL_NAME,
  BannerPosition,
  BannerStatus,
} from 'src/modules/banners/public-api';
import { ScheduledContentApprovalHandler } from './scheduled-content-approval.handler';

@Injectable()
export class BannerApprovalHandler extends ScheduledContentApprovalHandler {
  constructor(
    @InjectModel(BANNER_MODEL_NAME)
    testModel: Model<any>,
    @InjectModel(BANNER_MODEL_NAME, APPROVAL_PRODUCTION_CONNECTION_NAME)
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
        module: ChangeModule.BANNER,
        label: 'banner',
        titleField: 'title',
        orderDirection: 'desc',
        fields: [
          { name: 'title', requiredOnCreate: true, normalize: 'requiredText' },
          {
            name: 'description',
            requiredOnCreate: true,
            normalize: 'requiredText',
          },
          {
            name: 'linkUrl',
            requiredOnCreate: true,
            normalize: 'requiredText',
          },
          {
            name: 'imageUrl',
            requiredOnCreate: true,
            normalize: 'requiredText',
          },
          {
            name: 'status',
            normalize: 'enum',
            enumValues: Object.values(BannerStatus),
            defaultValue: BannerStatus.ACTIVE,
          },
          {
            name: 'position',
            normalize: 'enum',
            enumValues: Object.values(BannerPosition),
            defaultValue: BannerPosition.HOME,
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
   * Dọn ảnh đã stage khi rollback để không để lại file mồ côi trên S3.
   */
  protected async cleanupChangedAssetUrls(
    before?: Record<string, unknown> | null,
    after?: Record<string, unknown> | null,
  ): Promise<void> {
    const oldUrl = String(before?.imageUrl || '');
    const nextUrl = String(after?.imageUrl || '');
    if (!nextUrl || nextUrl === oldUrl) return;

    await this.safeDeleteFile(nextUrl, 'ảnh banner stage');
  }

  /**
   * Dọn ảnh production cũ sau khi apply update đã trỏ sang ảnh mới.
   */
  protected async cleanupReplacedProductionAssetUrls(
    before?: Record<string, unknown> | null,
    after?: Record<string, unknown> | null,
  ): Promise<void> {
    const oldUrl = String(before?.imageUrl || '');
    const nextUrl = String(after?.imageUrl || '');
    if (!oldUrl || oldUrl === nextUrl) return;

    await this.safeDeleteFile(oldUrl, 'ảnh banner production cũ');
  }

  /**
   * Dọn ảnh production khi bản ghi banner đã được xóa.
   */
  protected async cleanupRemovedProductionAssetUrls(
    snapshot?: Record<string, unknown> | null,
  ): Promise<void> {
    const imageUrl = String(snapshot?.imageUrl || '');
    if (!imageUrl) return;

    await this.safeDeleteFile(imageUrl, 'ảnh banner production');
  }

  private async safeDeleteFile(url: string, label: string): Promise<void> {
    try {
      await this.storageService.deleteFileByUrl(url);
    } catch (error) {
      console.error(`Không thể xóa ${label}:`, error);
    }
  }
}
