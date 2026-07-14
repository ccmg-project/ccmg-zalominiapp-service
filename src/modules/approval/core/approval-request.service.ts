import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  ChangeBatchType,
  ChangeModule,
  ChangeOperation,
  ChangeStatus,
} from '../constants/approval.constants';
import {
  ApprovalActor,
  ApprovalStageContext,
} from '../contracts/approval-handler.interface';
import { ChangeRequestRepository } from '../repositories/change-request.repository';
import { ChangeRequestDocument } from '../schemas/change-request.schema';
import { ApprovalModuleRegistryService } from './approval-module-registry.service';
import { ApprovalModuleToggleService } from './approval-module-toggle.service';

@Injectable()
export class ApprovalRequestService {
  constructor(
    private readonly changeRequestRepository: ChangeRequestRepository,
    private readonly registry: ApprovalModuleRegistryService,
    private readonly moduleToggle: ApprovalModuleToggleService,
  ) {}

  /**
   * Stage dữ liệu test qua handler, sau đó tạo request chờ duyệt.
   */
  async createRequest(input: ApprovalStageContext) {
    this.validateModuleAndOperation(input.module, input.operation);
    if (!this.moduleToggle.isEnabledFor(input.module)) {
      throw new BadRequestException('Module này chưa bật cơ chế approval.');
    }

    const requester = this.normalizeActor(input.requester);
    const payload = this.normalizePayload(input.payload);
    const batchInfo = this.normalizeBatchInfo(input);
    const handler = this.registry.get(input.module);
    const stageResult = await handler.stage({
      ...input,
      ...batchInfo,
      requester,
      payload,
    });
    const requestPayload =
      this.normalizePayload(stageResult.payload) || payload;

    const requestData = {
      requestId: randomUUID(),
      idempotencyKey: randomUUID(),
      module: input.module,
      operation: input.operation,
      status: ChangeStatus.PENDING,
      category: this.normalizeText(input.category),
      topicId: this.normalizeText(input.topicId),
      targetId: this.normalizeText(input.targetId),
      batchId: batchInfo.batchId,
      batchType: batchInfo.batchType,
      batchOrder: batchInfo.batchOrder,
      batchStt: batchInfo.batchStt,
      targetLabel: this.normalizeText(stageResult.targetLabel),
      summary:
        this.normalizeText(stageResult.summary) ||
        `${input.operation} ${input.module}`,
      payload: requestPayload,
      preview: {
        before: stageResult.preview?.before || null,
        after: stageResult.preview?.after || null,
        changedFields: stageResult.preview?.changedFields || [],
      },
      requestedBy: requester,
      staging: {
        testTargetId: this.normalizeText(stageResult.testTargetId),
        stagedAt: new Date(),
      },
    };

    let request;
    try {
      request = await this.changeRequestRepository.create(requestData);
    } catch (error) {
      // Nếu lưu request lỗi sau khi stage, cần rollback ngay để không để lại dữ liệu test/file mồ côi.
      await this.rollbackStagedData(handler, requestData);
      throw error;
    }

    return {
      ...request.toObject(),
      stagingData: stageResult.stagedData || null,
    };
  }

  /**
   * Trả về danh sách target đang có request DELETE còn hiệu lực để các màn hình staging loại khỏi danh sách quản trị.
   */
  async findActiveDeleteTargetIds(input: {
    module: ChangeModule;
    category?: string;
  }): Promise<string[]> {
    return this.changeRequestRepository.findActiveDeleteTargetIds(input);
  }

  private async rollbackStagedData(
    handler: ReturnType<ApprovalModuleRegistryService['get']>,
    requestData: Record<string, unknown>,
  ): Promise<void> {
    try {
      await handler.rollback(requestData as unknown as ChangeRequestDocument);
    } catch (error) {
      console.error(
        'Không thể rollback dữ liệu đã stage sau khi tạo request lỗi:',
        error,
      );
    }
  }

  private validateModuleAndOperation(
    module: ChangeModule,
    operation: ChangeOperation,
  ): void {
    if (!Object.values(ChangeModule).includes(module)) {
      throw new BadRequestException('Module approval không hợp lệ.');
    }
    if (!Object.values(ChangeOperation).includes(operation)) {
      throw new BadRequestException('Loại thao tác approval không hợp lệ.');
    }
  }

  private normalizeActor(actor: ApprovalActor): ApprovalActor {
    const id = this.normalizeText(actor?.id);
    const username = this.normalizeText(actor?.username);
    if (!id || !username) {
      throw new BadRequestException('Thiếu thông tin người tạo yêu cầu duyệt.');
    }

    return {
      id,
      username,
      displayName: this.normalizeText(actor.displayName || username),
      roles: Array.isArray(actor.roles)
        ? actor.roles.map((role) => this.normalizeText(role)).filter(Boolean)
        : [],
    };
  }

  private normalizePayload(
    payload?: Record<string, unknown> | null,
  ): Record<string, unknown> | null {
    return payload && typeof payload === 'object' ? payload : null;
  }

  private normalizeBatchInfo(input: ApprovalStageContext): {
    batchId: string;
    batchType: ChangeBatchType | '';
    batchOrder: number;
    batchStt: string;
  } {
    const batchId = this.normalizeText(input.batchId);
    const batchType = batchId ? this.resolveBatchType(input.batchType) : '';
    const batchOrder = Number(input.batchOrder);

    return {
      batchId,
      batchType,
      batchOrder:
        Number.isInteger(batchOrder) && batchOrder >= 0 ? batchOrder : 0,
      batchStt: batchId ? this.normalizeText(input.batchStt) : '',
    };
  }

  private resolveBatchType(
    batchType?: ChangeBatchType | string,
  ): ChangeBatchType | '' {
    const requestedBatchType = this.normalizeText(batchType);
    if (
      Object.values(ChangeBatchType).includes(
        requestedBatchType as ChangeBatchType,
      )
    ) {
      return requestedBatchType as ChangeBatchType;
    }

    return '';
  }

  private normalizeText(value: unknown): string {
    return String(value || '').trim();
  }
}
