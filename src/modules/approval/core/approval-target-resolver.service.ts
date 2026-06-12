import { BadRequestException, Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { sanitizeId } from '../../../common/utils/text-sanitizer.util';
import { ChangeModule } from '../constants/approval.constants';
import { ChangeTargetMapRepository } from '../repositories/change-target-map.repository';

interface ResolveTestTargetInput<TDocument> {
  module: ChangeModule;
  targetId: string;
  invalidIdMessage: string;
  findTestById: (id: string) => Promise<TDocument | null>;
  findProductionById?: (id: string) => Promise<TDocument | null>;
  findTestByPayload?: () => Promise<string>;
  findTestByProduction?: (document: TDocument) => Promise<string>;
  upsertDirectMap?: boolean;
}

interface ResolveRelatedTestIdInput<TDocument> {
  module: ChangeModule;
  targetId: unknown;
  findTestById: (id: string) => Promise<TDocument | null>;
  findProductionById?: (id: string) => Promise<TDocument | null>;
  findTestByProduction?: (document: TDocument) => Promise<string>;
}

@Injectable()
export class ApprovalTargetResolverService {
  constructor(
    private readonly targetMapRepository: ChangeTargetMapRepository,
  ) {}

  /**
   * Resolve target chính về ID trên DB test theo thứ tự map, direct id, payload và production snapshot.
   */
  async resolveTestTargetId<TDocument>(
    input: ResolveTestTargetInput<TDocument>,
  ): Promise<string> {
    const targetId = this.normalizeObjectId(
      input.targetId,
      input.invalidIdMessage,
    );

    const mappedTargetId = await this.findMappedTestTarget(input, targetId);
    if (mappedTargetId) return mappedTargetId;

    if (await input.findTestById(targetId)) {
      if (input.upsertDirectMap !== false) {
        await this.saveResolvedMap(input.module, targetId, targetId);
      }
      return targetId;
    }

    const payloadTargetId = await input.findTestByPayload?.();
    if (payloadTargetId) {
      await this.saveResolvedMap(input.module, targetId, payloadTargetId);
      return payloadTargetId;
    }

    const productionDocument = await input.findProductionById?.(targetId);
    if (productionDocument && input.findTestByProduction) {
      const productionTargetId =
        await input.findTestByProduction(productionDocument);
      if (productionTargetId) {
        await this.saveResolvedMap(input.module, targetId, productionTargetId);
        return productionTargetId;
      }
    }

    return '';
  }

  /**
   * Resolve ID liên quan như topicId, ưu tiên ID test trực tiếp rồi mới dùng map/production.
   */
  async resolveRelatedTestId<TDocument>(
    input: ResolveRelatedTestIdInput<TDocument>,
  ): Promise<string> {
    const targetId = sanitizeId(input.targetId);
    if (!Types.ObjectId.isValid(targetId)) return '';

    if (await input.findTestById(targetId)) return targetId;

    const mappedTargetId = await this.findMappedTestTarget(input, targetId);
    if (mappedTargetId) return mappedTargetId;

    const productionDocument = await input.findProductionById?.(targetId);
    if (productionDocument && input.findTestByProduction) {
      const productionTargetId =
        await input.findTestByProduction(productionDocument);
      if (productionTargetId) {
        await this.saveResolvedMap(input.module, targetId, productionTargetId);
        return productionTargetId;
      }
    }

    return '';
  }

  /**
   * Tìm target test từ change_target_maps và xác nhận bản ghi test còn tồn tại.
   */
  private async findMappedTestTarget<TDocument>(
    input: Pick<ResolveTestTargetInput<TDocument>, 'module' | 'findTestById'>,
    productionTargetId: string,
  ): Promise<string> {
    const mappedTargetId = await this.targetMapRepository.findTestId(
      input.module,
      productionTargetId,
    );
    if (!mappedTargetId) return '';

    const mappedDocument = await input.findTestById(mappedTargetId);
    return mappedDocument ? mappedTargetId : '';
  }

  private async saveResolvedMap(
    module: ChangeModule,
    productionTargetId: string,
    testTargetId: string,
  ): Promise<void> {
    await this.targetMapRepository.upsert({
      module,
      productionTargetId,
      testTargetId,
    });
  }

  private normalizeObjectId(value: unknown, message: string): string {
    const objectId = sanitizeId(value);
    if (!Types.ObjectId.isValid(objectId)) {
      throw new BadRequestException(message);
    }

    return objectId;
  }
}
