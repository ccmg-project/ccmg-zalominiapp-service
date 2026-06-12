import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import {
  normalizeMultilineContent,
  normalizeQuestionContent,
} from '../../../common/utils/text-sanitizer.util';
import {
  ChangeModule,
  ChangeOperation,
} from '../../approval/constants/approval.constants';
import { ApprovalActor } from '../../approval/contracts/approval-handler.interface';
import { ApprovalModuleToggleService } from '../../approval/core/approval-module-toggle.service';
import { ApprovalRequestService } from '../../approval/core/approval-request.service';
import { ExamCategory } from '../../exams/schemas/exam.schema';
import { CheckTopicDuplicateRequestDto } from '../dto/request/check-topic-duplicate.request.dto';
import { CreateTopicRequestDto } from '../dto/request/create-topic.request.dto';
import { TopicQueryRequestDto } from '../dto/request/topic-query.request.dto';
import { UpdateTopicRequestDto } from '../dto/request/update-topic.request.dto';
import { TopicDto, TopicListResponse } from '../interfaces/topic.interface';
import { TopicRepository, TopicResponse } from '../repositories/topic.repository';

@Injectable()
export class TopicService {
  constructor(
    private readonly topicRepository: TopicRepository,
    private readonly approvalToggle: ApprovalModuleToggleService,
    private readonly approvalRequestService: ApprovalRequestService,
  ) {}

  /**
   * Kiểm tra category hợp lệ theo enum đang dùng chung với Question/Exam.
   */
  private validateCategory(category: string): ExamCategory {
    if (!Object.values(ExamCategory).includes(category as ExamCategory)) {
      throw new BadRequestException('Category không hợp lệ.');
    }

    return category as ExamCategory;
  }

  /**
   * Kiểm tra ObjectId trước khi truy vấn MongoDB để trả lỗi rõ ràng.
   */
  private validateObjectId(id: string, label: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(`${label} không hợp lệ.`);
    }
  }

  /**
   * Chỉ cho phép cập nhật khi payload có ít nhất một trường hợp lệ.
   */
  private assertUpdatePayload(dto: UpdateTopicRequestDto): void {
    if (!Object.keys(dto || {}).length) {
      throw new BadRequestException('Cần ít nhất 1 trường để cập nhật.');
    }
  }

  /**
   * Đảm bảo chủ đề tồn tại và thuộc đúng category trên route.
   */
  private async getTopicOrThrow(
    category: ExamCategory,
    topicId: string,
  ): Promise<TopicResponse> {
    this.validateObjectId(topicId, 'ID chủ đề');

    const topic = await this.topicRepository.findById(topicId);
    if (!topic || topic.category !== category) {
      throw new NotFoundException('Không tìm thấy chủ đề.');
    }

    return topic;
  }

  /**
   * Chuẩn hóa response theo cấu trúc admin cũ để frontend quản trị dễ dùng.
   */
  private mapTopic(topic: TopicResponse): TopicDto {
    return {
      id: topic._id.toString(),
      topicName: topic.topicName,
      category: topic.category,
      description: topic.description || '',
      createdAt: topic.createdAt,
      updatedAt: topic.updatedAt,
    };
  }

  /**
   * Lấy danh sách chủ đề theo category, hỗ trợ phân trang và tìm kiếm.
   */
  async findTopicsByCategory(
    categoryParam: string,
    query: TopicQueryRequestDto,
  ): Promise<TopicListResponse> {
    const category = this.validateCategory(categoryParam);
    const { data, total } = await this.topicRepository.findByCategory(
      category,
      query,
    );
    const page = query.page || 1;
    const limit = query.limit || 20;

    const appliedFilters: Record<string, unknown> = { category };
    if (query.search) appliedFilters.search = query.search;

    return {
      data: data.map((topic) => this.mapTopic(topic)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      appliedFilters,
    };
  }

  /**
   * Lấy chi tiết chủ đề theo category và topicId.
   */
  async findTopicById(categoryParam: string, topicId: string): Promise<TopicDto> {
    const category = this.validateCategory(categoryParam);
    const topic = await this.getTopicOrThrow(category, topicId);

    return this.mapTopic(topic);
  }

  /**
   * Kiểm tra trùng tên chủ đề trong cùng category.
   */
  async checkDuplicateTopicName(
    categoryParam: string,
    query: CheckTopicDuplicateRequestDto,
  ): Promise<{ exists: boolean }> {
    const category = this.validateCategory(categoryParam);
    const topicName = normalizeQuestionContent(query.name);
    const exists = await this.topicRepository.existsByName(
      category,
      topicName,
      query.excludeId,
    );

    return { exists };
  }

  /**
   * Tạo chủ đề mới sau khi chuẩn hóa tên và kiểm tra trùng.
   */
  async createTopic(
    categoryParam: string,
    dto: CreateTopicRequestDto,
    approvalActor?: ApprovalActor,
  ): Promise<TopicDto | Record<string, unknown>> {
    const category = this.validateCategory(categoryParam);
    const topicName = normalizeQuestionContent(dto.topicName);

    if (await this.topicRepository.existsByName(category, topicName)) {
      throw new BadRequestException(`Tên chủ đề "${topicName}" đã tồn tại.`);
    }

    const payload = {
      topicName,
      category,
      description: normalizeMultilineContent(dto.description),
    };

    if (this.shouldQueueApproval()) {
      return this.approvalRequestService.createRequest({
        module: ChangeModule.TOPIC,
        operation: ChangeOperation.CREATE,
        category,
        payload,
        requester: this.requireApprovalActor(approvalActor),
      });
    }

    const created = await this.topicRepository.create(payload);

    return this.mapTopic(created);
  }

  /**
   * Cập nhật chủ đề, chỉ ghi các trường được gửi lên.
   */
  async updateTopic(
    categoryParam: string,
    topicId: string,
    dto: UpdateTopicRequestDto,
    approvalActor?: ApprovalActor,
  ): Promise<TopicDto | Record<string, unknown>> {
    const category = this.validateCategory(categoryParam);
    this.assertUpdatePayload(dto);
    await this.getTopicOrThrow(category, topicId);

    const updateData: Partial<TopicResponse> = {};
    if (Object.prototype.hasOwnProperty.call(dto, 'topicName')) {
      const topicName = normalizeQuestionContent(dto.topicName);
      if (await this.topicRepository.existsByName(category, topicName, topicId)) {
        throw new BadRequestException(`Tên chủ đề "${topicName}" đã tồn tại.`);
      }
      updateData.topicName = topicName;
    }

    if (Object.prototype.hasOwnProperty.call(dto, 'description')) {
      updateData.description = normalizeMultilineContent(dto.description);
    }

    if (this.shouldQueueApproval()) {
      return this.approvalRequestService.createRequest({
        module: ChangeModule.TOPIC,
        operation: ChangeOperation.UPDATE,
        category,
        targetId: topicId,
        payload: updateData as Record<string, unknown>,
        requester: this.requireApprovalActor(approvalActor),
      });
    }

    const updated = await this.topicRepository.updateById(topicId, updateData);
    if (!updated) {
      throw new NotFoundException('Không tìm thấy chủ đề.');
    }

    return this.mapTopic(updated);
  }

  /**
   * Xóa chủ đề và toàn bộ bài học con để giữ dữ liệu nhất quán.
   */
  async deleteTopic(
    categoryParam: string,
    topicId: string,
    approvalActor?: ApprovalActor,
  ): Promise<{ deleted: true; deletedLessonCount: number } | Record<string, unknown>> {
    const category = this.validateCategory(categoryParam);
    await this.getTopicOrThrow(category, topicId);

    if (this.shouldQueueApproval()) {
      return this.approvalRequestService.createRequest({
        module: ChangeModule.TOPIC,
        operation: ChangeOperation.DELETE,
        category,
        targetId: topicId,
        payload: { deleted: true },
        requester: this.requireApprovalActor(approvalActor),
      });
    }

    const { deletedTopic, deletedLessonCount } =
      await this.topicRepository.deleteTopicWithLessons(topicId);
    if (!deletedTopic) {
      throw new NotFoundException('Không tìm thấy chủ đề.');
    }

    return { deleted: true, deletedLessonCount };
  }

  /**
   * Kiểm tra topic có đang dùng luồng approval hay không.
   */
  private shouldQueueApproval(): boolean {
    return this.approvalToggle.isEnabledFor(ChangeModule.TOPIC);
  }

  /**
   * Bắt buộc có thông tin người thao tác để lưu audit request approval.
   */
  private requireApprovalActor(actor?: ApprovalActor): ApprovalActor {
    if (!actor) {
      throw new BadRequestException('Thiếu thông tin người tạo yêu cầu duyệt.');
    }
    return actor;
  }
}
