import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { sanitizeId } from '../../../common/utils/text-sanitizer.util';
import { ChangeModule, ChangeStatus } from '../constants/approval.constants';
import { ChangeRequestRepository } from '../repositories/change-request.repository';
import { ChangeTargetMapRepository } from '../repositories/change-target-map.repository';

interface ResolveProductionTargetInput<TDocument> {
  module: ChangeModule;
  label: string;
  targetId?: unknown;
  testTargetId?: unknown;
  sourceRequestId?: string;
  findProductionById: (id: string) => Promise<TDocument | null>;
  findProductionByPayload?: () => Promise<string>;
}

@Injectable()
export class ApprovalProductionTargetResolverService {
  constructor(
    private readonly targetMapRepository: ChangeTargetMapRepository,
    private readonly changeRequestRepository: ChangeRequestRepository,
  ) {}

  /**
   * Resolve ID production cho UPDATE/DELETE theo thứ tự an toàn và thống nhất giữa các module.
   */
  async resolveProductionTargetId<TDocument>(
    input: ResolveProductionTargetInput<TDocument>,
  ): Promise<string> {
    const targetId = sanitizeId(input.targetId);
    const testTargetId = sanitizeId(input.testTargetId || targetId);

    const directProductionId = await this.findExistingProductionId(
      input,
      targetId,
    );
    if (directProductionId) return directProductionId;

    const mappedProductionId = await this.findMappedProductionId(
      input,
      testTargetId,
    );
    if (mappedProductionId) return mappedProductionId;

    const sameIdProductionId = await this.findExistingProductionId(
      input,
      testTargetId,
    );
    if (sameIdProductionId) return sameIdProductionId;

    const payloadProductionId = await this.findPayloadProductionId(input);
    if (payloadProductionId) {
      await this.saveResolvedMap(input, testTargetId, payloadProductionId);
      return payloadProductionId;
    }

    const createRequestProductionId = await this.resolveFromCreateRequest(
      input,
      testTargetId,
    );
    if (createRequestProductionId) return createRequestProductionId;

    throw new NotFoundException(
      `Không tìm thấy ${input.label} production để áp dụng thay đổi.`,
    );
  }

  /**
   * Kiểm tra ID có tồn tại trong production trước khi dùng để tránh dùng nhầm ID test.
   */
  private async findExistingProductionId<TDocument>(
    input: ResolveProductionTargetInput<TDocument>,
    value: unknown,
  ): Promise<string> {
    const id = sanitizeId(value);
    if (!id) return '';

    const document = await input.findProductionById(id);
    return document ? id : '';
  }

  /**
   * Resolve production ID từ bảng mapping test-production và xác nhận production còn tồn tại.
   */
  private async findMappedProductionId<TDocument>(
    input: ResolveProductionTargetInput<TDocument>,
    testTargetId: string,
  ): Promise<string> {
    if (!testTargetId) return '';

    const mappedId = await this.targetMapRepository.findProductionId(
      input.module,
      testTargetId,
    );
    return this.findExistingProductionId(input, mappedId);
  }

  /**
   * Fallback theo định danh nghiệp vụ như title, term, name hoặc nội dung câu hỏi.
   */
  private async findPayloadProductionId<TDocument>(
    input: ResolveProductionTargetInput<TDocument>,
  ): Promise<string> {
    const payloadTargetId = await input.findProductionByPayload?.();
    return this.findExistingProductionId(input, payloadTargetId);
  }

  /**
   * Nếu bản ghi test được tạo từ request CREATE trước đó, trạng thái request đó quyết định apply tiếp được hay không.
   */
  private async resolveFromCreateRequest<TDocument>(
    input: ResolveProductionTargetInput<TDocument>,
    testTargetId: string,
  ): Promise<string> {
    if (!testTargetId) return '';

    const latestCreate =
      await this.changeRequestRepository.findLatestCreateRequestByTarget({
        module: input.module,
        targetId: testTargetId,
        statuses: [
          ChangeStatus.PENDING,
          ChangeStatus.APPROVED,
          ChangeStatus.FAILED,
          ChangeStatus.REJECTED,
          ChangeStatus.APPLIED,
        ],
      });
    if (!latestCreate) return '';

    if (
      [
        ChangeStatus.PENDING,
        ChangeStatus.APPROVED,
        ChangeStatus.FAILED,
      ].includes(latestCreate.status)
    ) {
      throw new ConflictException(
        `${input.label} production chưa sẵn sàng. Hãy xử lý request CREATE ${latestCreate.requestId} trước.`,
      );
    }

    if (latestCreate.status === ChangeStatus.REJECTED) {
      throw new ConflictException(
        `Không thể áp dụng ${input.label} vì request CREATE trước đó đã bị từ chối.`,
      );
    }

    const appliedId = sanitizeId(
      latestCreate.apply?.applyResult?.id ||
        latestCreate.apply?.applyResult?._id,
    );
    const productionId = await this.findExistingProductionId(input, appliedId);
    if (productionId) {
      await this.saveResolvedMap(input, testTargetId, productionId);
    }

    return productionId;
  }

  /**
   * Lưu mapping mới khi resolver tìm được cặp test-production từ fallback.
   */
  private async saveResolvedMap<TDocument>(
    input: ResolveProductionTargetInput<TDocument>,
    testTargetId: string,
    productionTargetId: string,
  ): Promise<void> {
    if (!testTargetId || !productionTargetId) return;

    await this.targetMapRepository.upsert({
      module: input.module,
      testTargetId,
      productionTargetId,
      sourceRequestId: input.sourceRequestId || '',
    });
  }
}
