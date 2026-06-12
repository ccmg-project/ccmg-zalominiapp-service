import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import {
  normalizeHtmlContent,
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
import { TopicRepository, TopicResponse } from '../../topics/repositories/topic.repository';
import { CreateLessonRequestDto } from '../dto/request/create-lesson.request.dto';
import { LessonQueryRequestDto } from '../dto/request/lesson-query.request.dto';
import { UpdateLessonRequestDto } from '../dto/request/update-lesson.request.dto';
import { LessonDto, LessonListResponse } from '../interfaces/lesson.interface';
import { LessonRepository, LessonResponse } from '../repositories/lesson.repository';

@Injectable()
export class LessonService {
  constructor(
    private readonly lessonRepository: LessonRepository,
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
  private assertUpdatePayload(dto: UpdateLessonRequestDto): void {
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
   * Đảm bảo bài học tồn tại, thuộc đúng topic và category trên route.
   */
  private async getLessonOrThrow(
    category: ExamCategory,
    topicId: string,
    lessonId: string,
  ): Promise<LessonResponse> {
    this.validateObjectId(lessonId, 'ID bài học');

    const lesson = await this.lessonRepository.findById(lessonId);
    if (
      !lesson ||
      lesson.category !== category ||
      lesson.topicId.toString() !== topicId
    ) {
      throw new NotFoundException('Không tìm thấy bài học.');
    }

    return lesson;
  }

  /**
   * Chuẩn hóa response theo cấu trúc admin cũ để frontend quản trị dễ dùng.
   */
  private mapLesson(lesson: LessonResponse): LessonDto {
    return {
      id: lesson._id.toString(),
      lessonName: lesson.lessonName,
      order: lesson.order,
      topicId: lesson.topicId.toString(),
      category: lesson.category,
      description: lesson.description || '',
      content: lesson.content,
      imageUrl: lesson.imageUrl,
      createdAt: lesson.createdAt,
      updatedAt: lesson.updatedAt,
    };
  }

  /**
   * Lấy danh sách bài học theo topic, hỗ trợ phân trang và tìm kiếm.
   */
  async findLessonsByTopicId(
    categoryParam: string,
    topicId: string,
    query: LessonQueryRequestDto,
  ): Promise<LessonListResponse> {
    const category = this.validateCategory(categoryParam);
    await this.getTopicOrThrow(category, topicId);

    const { data, total } = await this.lessonRepository.findByTopicId(
      category,
      topicId,
      query,
    );
    const page = query.page || 1;
    const limit = query.limit || 20;

    const appliedFilters: Record<string, unknown> = { category, topicId };
    if (query.search) appliedFilters.search = query.search;

    return {
      data: data.map((lesson) => this.mapLesson(lesson)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      appliedFilters,
    };
  }

  /**
   * Lấy chi tiết bài học theo category, topicId và lessonId.
   */
  async findLessonById(
    categoryParam: string,
    topicId: string,
    lessonId: string,
  ): Promise<LessonDto> {
    const category = this.validateCategory(categoryParam);
    await this.getTopicOrThrow(category, topicId);
    const lesson = await this.getLessonOrThrow(category, topicId, lessonId);

    return this.mapLesson(lesson);
  }

  /**
   * Tạo bài học mới, tự sinh order nếu payload không truyền order.
   */
  async createLesson(
    categoryParam: string,
    topicId: string,
    dto: CreateLessonRequestDto,
    approvalActor?: ApprovalActor,
  ): Promise<LessonDto | Record<string, unknown>> {
    const category = this.validateCategory(categoryParam);
    await this.getTopicOrThrow(category, topicId);

    const lessonName = normalizeQuestionContent(dto.lessonName);
    if (await this.lessonRepository.existsByName(topicId, lessonName)) {
      throw new BadRequestException(`Tên bài học "${lessonName}" đã tồn tại.`);
    }

    const finalOrder =
      dto.order ?? ((await this.lessonRepository.findLastOrder(topicId)) ?? 0) + 1;
    if (await this.lessonRepository.existsByOrder(topicId, finalOrder)) {
      throw new BadRequestException(
        `Thứ tự ${finalOrder} đã được sử dụng bởi bài học khác.`,
      );
    }

    const payload = {
      lessonName,
      order: finalOrder,
      topicId: new Types.ObjectId(topicId),
      category,
      description: normalizeMultilineContent(dto.description),
      content: normalizeHtmlContent(dto.content),
      imageUrl: dto.imageUrl,
    };

    if (this.shouldQueueApproval()) {
      return this.approvalRequestService.createRequest({
        module: ChangeModule.LESSON,
        operation: ChangeOperation.CREATE,
        category,
        topicId,
        payload: { ...payload, topicId },
        requester: this.requireApprovalActor(approvalActor),
      });
    }

    const created = await this.lessonRepository.create(payload);

    return this.mapLesson(created);
  }

  /**
   * Cập nhật bài học, kiểm tra trùng tên và trùng thứ tự trong cùng topic.
   */
  async updateLesson(
    categoryParam: string,
    topicId: string,
    lessonId: string,
    dto: UpdateLessonRequestDto,
    approvalActor?: ApprovalActor,
  ): Promise<LessonDto | Record<string, unknown>> {
    const category = this.validateCategory(categoryParam);
    this.assertUpdatePayload(dto);
    await this.getTopicOrThrow(category, topicId);
    await this.getLessonOrThrow(category, topicId, lessonId);

    const updateData: Partial<LessonResponse> = {};
    if (Object.prototype.hasOwnProperty.call(dto, 'lessonName')) {
      const lessonName = normalizeQuestionContent(dto.lessonName);
      if (
        await this.lessonRepository.existsByName(
          topicId,
          lessonName,
          lessonId,
        )
      ) {
        throw new BadRequestException(`Tên bài học "${lessonName}" đã tồn tại.`);
      }
      updateData.lessonName = lessonName;
    }

    if (Object.prototype.hasOwnProperty.call(dto, 'order')) {
      const order = Number(dto.order);
      if (await this.lessonRepository.existsByOrder(topicId, order, lessonId)) {
        throw new BadRequestException(
          `Thứ tự ${order} đã được sử dụng bởi bài học khác.`,
        );
      }
      updateData.order = order;
    }

    if (Object.prototype.hasOwnProperty.call(dto, 'description')) {
      updateData.description = normalizeMultilineContent(dto.description);
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'content')) {
      updateData.content = normalizeHtmlContent(dto.content);
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'imageUrl')) {
      updateData.imageUrl = dto.imageUrl;
    }

    if (this.shouldQueueApproval()) {
      return this.approvalRequestService.createRequest({
        module: ChangeModule.LESSON,
        operation: ChangeOperation.UPDATE,
        category,
        topicId,
        targetId: lessonId,
        payload: { ...updateData, topicId, category } as Record<string, unknown>,
        requester: this.requireApprovalActor(approvalActor),
      });
    }

    const updated = await this.lessonRepository.updateById(lessonId, updateData);
    if (!updated) {
      throw new NotFoundException('Không tìm thấy bài học.');
    }

    return this.mapLesson(updated);
  }

  /**
   * Xóa bài học theo ID sau khi xác nhận đúng topic và category.
   */
  async deleteLesson(
    categoryParam: string,
    topicId: string,
    lessonId: string,
    approvalActor?: ApprovalActor,
  ): Promise<{ deleted: true } | Record<string, unknown>> {
    const category = this.validateCategory(categoryParam);
    await this.getTopicOrThrow(category, topicId);
    await this.getLessonOrThrow(category, topicId, lessonId);

    if (this.shouldQueueApproval()) {
      return this.approvalRequestService.createRequest({
        module: ChangeModule.LESSON,
        operation: ChangeOperation.DELETE,
        category,
        topicId,
        targetId: lessonId,
        payload: { deleted: true, topicId, category },
        requester: this.requireApprovalActor(approvalActor),
      });
    }

    const deleted = await this.lessonRepository.deleteById(lessonId);
    if (!deleted) {
      throw new NotFoundException('Không tìm thấy bài học.');
    }

    return { deleted: true };
  }

  /**
   * Kiểm tra lesson có đang dùng luồng approval hay không.
   */
  private shouldQueueApproval(): boolean {
    return this.approvalToggle.isEnabledFor(ChangeModule.LESSON);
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
