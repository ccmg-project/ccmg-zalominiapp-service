import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  APPROVAL_PRODUCTION_CONNECTION_NAME,
  ChangeModule,
} from '../constants/approval.constants';
import { ApprovalModuleRegistryService } from '../core/approval-module-registry.service';
import { ApprovalProductionTargetResolverService } from '../core/approval-production-target-resolver.service';
import { ApprovalTargetResolverService } from '../core/approval-target-resolver.service';
import { ChangeTargetMapRepository } from '../repositories/change-target-map.repository';
import {
  Announcement,
  AnnouncementStatus,
} from '../../announcements/schemas/announcement.schema';
import { ScheduledContentApprovalHandler } from './scheduled-content-approval.handler';

@Injectable()
export class AnnouncementApprovalHandler extends ScheduledContentApprovalHandler {
  constructor(
    @InjectModel(Announcement.name)
    testModel: Model<Announcement>,
    @InjectModel(Announcement.name, APPROVAL_PRODUCTION_CONNECTION_NAME)
    productionModel: Model<Announcement>,
    targetMapRepository: ChangeTargetMapRepository,
    targetResolver: ApprovalTargetResolverService,
    productionTargetResolver: ApprovalProductionTargetResolverService,
    registry: ApprovalModuleRegistryService,
  ) {
    super(
      {
        module: ChangeModule.ANNOUNCEMENT,
        label: 'thông báo',
        titleField: 'title',
        orderDirection: 'asc',
        fields: [
          { name: 'title', requiredOnCreate: true, normalize: 'requiredText' },
          { name: 'targetUrl', normalize: 'text', defaultValue: '' },
          { name: 'type', normalize: 'text', defaultValue: 'info' },
          {
            name: 'status',
            normalize: 'enum',
            enumValues: Object.values(AnnouncementStatus),
            defaultValue: AnnouncementStatus.ACTIVE,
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
}
