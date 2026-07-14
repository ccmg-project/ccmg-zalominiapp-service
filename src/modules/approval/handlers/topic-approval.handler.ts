import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  escapeRegex,
  normalizeMultilineContent,
  normalizeQuestionContent,
  sanitizeId,
} from '../../../common/utils/text-sanitizer.util';
import { ExamCategory } from 'src/modules/exams/public-api';
import { LESSON_MODEL_NAME } from 'src/modules/lessons/public-api';
import { TOPIC_MODEL_NAME } from 'src/modules/topics/public-api';
import {
  APPROVAL_PRODUCTION_CONNECTION_NAME,
  ChangeModule,
} from '../constants/approval.constants';
import { ApprovalModuleRegistryService } from '../core/approval-module-registry.service';
import { ApprovalProductionTargetResolverService } from '../core/approval-production-target-resolver.service';
import { ApprovalTargetResolverService } from '../core/approval-target-resolver.service';
import { GenericCrudApprovalHandler } from '../generic/generic-crud-approval.handler';
import { ChangeTargetMapRepository } from '../repositories/change-target-map.repository';

type TopicApprovalPayload = Record<string, unknown>;
type AnyDocument = Record<string, unknown> & {
  _id?: unknown;
  toObject?: (options?: Record<string, unknown>) => Record<string, unknown>;
};

@Injectable()
export class TopicApprovalHandler
  extends GenericCrudApprovalHandler<TopicApprovalPayload, AnyDocument>
  implements OnApplicationBootstrap
{
  constructor(
    @InjectModel(TOPIC_MODEL_NAME)
    testTopicModel: Model<AnyDocument>,
    @InjectModel(LESSON_MODEL_NAME)
    testLessonModel: Model<AnyDocument>,
    @InjectModel(TOPIC_MODEL_NAME, APPROVAL_PRODUCTION_CONNECTION_NAME)
    productionTopicModel: Model<AnyDocument>,
    @InjectModel(LESSON_MODEL_NAME, APPROVAL_PRODUCTION_CONNECTION_NAME)
    productionLessonModel: Model<AnyDocument>,
    private readonly targetMapRepository: ChangeTargetMapRepository,
    private readonly targetResolver: ApprovalTargetResolverService,
    private readonly productionTargetResolver: ApprovalProductionTargetResolverService,
    private readonly registry: ApprovalModuleRegistryService,
  ) {
    super({
      module: ChangeModule.TOPIC,
      label: 'chủ đề',
      normalizePayload: (payload) =>
        TopicApprovalHandler.normalizePayload(payload),
      buildSnapshot: (document) => TopicApprovalHandler.buildSnapshot(document),
      validateCreate: async (payload) => {
        TopicApprovalHandler.assertTopicPayload(payload, true);
        await TopicApprovalHandler.ensureUniqueTopic(testTopicModel, payload);
      },
      validateUpdate: async (id, payload) => {
        TopicApprovalHandler.requireObjectId(id, 'ID chủ đề không hợp lệ.');
        TopicApprovalHandler.assertTopicPayload(payload, false);
        const current = await TopicApprovalHandler.findTopicOrThrow(
          testTopicModel,
          id,
        );
        await TopicApprovalHandler.ensureUniqueTopic(testTopicModel, payload, {
          excludeId: id,
          fallbackCategory: sanitizeId(current.category),
        });
      },
      validateDelete: async (id) => {
        TopicApprovalHandler.requireObjectId(id, 'ID chủ đề không hợp lệ.');
        await TopicApprovalHandler.findTopicOrThrow(testTopicModel, id);
      },
      createTest: (payload) =>
        TopicApprovalHandler.createTopic(testTopicModel, payload),
      updateTest: (id, payload) =>
        TopicApprovalHandler.updateTopic(testTopicModel, id, payload),
      deleteTest: (id) =>
        TopicApprovalHandler.deleteTopicWithLessons(
          testTopicModel,
          testLessonModel,
          id,
        ),
      createProduction: async (payload) => {
        await TopicApprovalHandler.ensureUniqueTopic(
          productionTopicModel,
          payload,
        );
        return TopicApprovalHandler.createTopic(productionTopicModel, payload);
      },
      updateProduction: async (id, payload) => {
        const current = await TopicApprovalHandler.findTopicOrThrow(
          productionTopicModel,
          id,
        );
        await TopicApprovalHandler.ensureUniqueTopic(
          productionTopicModel,
          payload,
          { excludeId: id, fallbackCategory: sanitizeId(current.category) },
        );
        return TopicApprovalHandler.updateTopic(
          productionTopicModel,
          id,
          payload,
        );
      },
      deleteProduction: async (id) => {
        const deleted = await TopicApprovalHandler.deleteTopicWithLessons(
          productionTopicModel,
          productionLessonModel,
          id,
        );
        await TopicApprovalHandler.removeDeletedLessonMaps(
          targetMapRepository,
          deleted,
        );
        return deleted;
      },
      findTestById: (id) => TopicApprovalHandler.findTopic(testTopicModel, id),
      findProductionById: (id) =>
        TopicApprovalHandler.findTopic(productionTopicModel, id),
      resolveTestTargetId: (id, context) =>
        targetResolver.resolveTestTargetId({
          module: ChangeModule.TOPIC,
          targetId: id,
          invalidIdMessage: 'ID chủ đề không hợp lệ.',
          findTestById: (targetId) =>
            TopicApprovalHandler.findTopic(testTopicModel, targetId),
          findProductionById: (targetId) =>
            TopicApprovalHandler.findTopic(productionTopicModel, targetId),
          findTestByPayload: () =>
            TopicApprovalHandler.findTopicTestIdByIdentity(
              testTopicModel,
              sanitizeId(context.category || context.payload.category),
              context.payload.topicName,
            ),
          findTestByProduction: (productionTopic) => {
            const snapshot =
              TopicApprovalHandler.buildSnapshot(productionTopic);
            return TopicApprovalHandler.findTopicTestIdByIdentity(
              testTopicModel,
              snapshot.category,
              snapshot.topicName,
            );
          },
        }),
      restoreTest: (id, snapshot) =>
        TopicApprovalHandler.restoreTopic(testTopicModel, id, snapshot),
      recreateTest: (id, snapshot) =>
        TopicApprovalHandler.recreateTopicWithLessons(
          testTopicModel,
          testLessonModel,
          id,
          snapshot,
        ),
      resolveProductionId: (testTargetId) =>
        targetMapRepository.findProductionId(ChangeModule.TOPIC, testTargetId),
      resolveProductionTargetId: ({ changeRequest, targetId, testTargetId }) =>
        productionTargetResolver.resolveProductionTargetId({
          module: ChangeModule.TOPIC,
          label: 'chủ đề',
          targetId,
          testTargetId,
          sourceRequestId: changeRequest.requestId,
          findProductionById: (id) =>
            TopicApprovalHandler.findTopic(productionTopicModel, id),
          findProductionByPayload: () =>
            TopicApprovalHandler.findTopicTestIdByIdentity(
              productionTopicModel,
              changeRequest.preview?.after?.category ||
                changeRequest.preview?.before?.category,
              changeRequest.preview?.after?.topicName ||
                changeRequest.preview?.before?.topicName,
            ),
        }),
      saveTargetMap: (input) =>
        targetMapRepository.upsert({
          module: ChangeModule.TOPIC,
          ...input,
        }),
      removeTargetMap: (productionTargetId) =>
        targetMapRepository.removeByProductionId(
          ChangeModule.TOPIC,
          productionTargetId,
        ),
    });
  }

  /**
   * Đăng ký handler topic vào approval core khi các model đã sẵn sàng.
   */
  onApplicationBootstrap(): void {
    this.registry.register(this);
  }

  /**
   * Chuẩn hóa payload theo schema topic, bỏ các field không thuộc nghiệp vụ.
   */
  private static normalizePayload(
    payload: TopicApprovalPayload,
  ): Record<string, unknown> {
    const source = payload && typeof payload === 'object' ? payload : {};
    const data: Record<string, unknown> = {};

    if (Object.prototype.hasOwnProperty.call(source, 'topicName')) {
      data.topicName = normalizeQuestionContent(source.topicName);
    }
    if (Object.prototype.hasOwnProperty.call(source, 'category')) {
      data.category = this.normalizeCategory(source.category);
    }
    if (Object.prototype.hasOwnProperty.call(source, 'description')) {
      data.description = normalizeMultilineContent(source.description);
    }

    return data;
  }

  /**
   * Tạo snapshot gọn để preview, apply result và rollback cùng đọc một cấu trúc.
   */
  private static buildSnapshot(document: AnyDocument): Record<string, unknown> {
    const raw = this.toPlainObject(document);
    const topicSource =
      raw.topic && typeof raw.topic === 'object'
        ? this.toPlainObject(raw.topic as AnyDocument)
        : raw;
    const id = sanitizeId(topicSource.id || topicSource._id || raw._id);

    return {
      ...topicSource,
      id,
      _id: id,
      category: sanitizeId(topicSource.category),
      topicName: sanitizeId(topicSource.topicName),
      description: sanitizeId(topicSource.description),
      deletedLessons: Array.isArray(raw.deletedLessons)
        ? raw.deletedLessons.map((lesson) => this.buildLessonSnapshot(lesson))
        : undefined,
      deletedLessonCount: Number(raw.deletedLessonCount || 0),
    };
  }

  /**
   * Kiểm tra payload topic có đủ dữ liệu bắt buộc và không bị update rỗng.
   */
  private static assertTopicPayload(
    payload: Record<string, unknown>,
    isCreate: boolean,
  ): void {
    if (!Object.keys(payload).length) {
      throw new BadRequestException('Không có dữ liệu chủ đề cần xử lý.');
    }

    if (isCreate && !sanitizeId(payload.topicName)) {
      throw new BadRequestException('Tên chủ đề không được để trống.');
    }
    if (isCreate && !sanitizeId(payload.category)) {
      throw new BadRequestException('Category không được để trống.');
    }
  }

  /**
   * Chặn trùng tên chủ đề trong cùng category để giữ dữ liệu quản trị duy nhất.
   */
  private static async ensureUniqueTopic(
    model: Model<AnyDocument>,
    payload: Record<string, unknown>,
    options: { excludeId?: string; fallbackCategory?: string } = {},
  ): Promise<void> {
    const topicName = sanitizeId(payload.topicName);
    if (!topicName) return;

    const category = sanitizeId(payload.category || options.fallbackCategory);
    if (!category) {
      throw new BadRequestException(
        'Thiếu category khi kiểm tra trùng chủ đề.',
      );
    }

    const filter: Record<string, unknown> = {
      category,
      topicName: { $regex: this.createFlexibleRegex(topicName) },
    };
    if (options.excludeId) {
      filter._id = { $ne: new Types.ObjectId(options.excludeId) };
    }

    if (await model.exists(filter)) {
      throw new BadRequestException(`Tên chủ đề "${topicName}" đã tồn tại.`);
    }
  }

  private static async createTopic(
    model: Model<AnyDocument>,
    payload: Record<string, unknown>,
  ): Promise<AnyDocument> {
    const created = await model.create(payload);
    return this.findTopicOrThrow(model, sanitizeId(created._id));
  }

  private static async updateTopic(
    model: Model<AnyDocument>,
    id: string,
    payload: Record<string, unknown>,
  ): Promise<AnyDocument> {
    const updated = await model
      .findByIdAndUpdate(id, payload, { new: true })
      .exec();
    if (!updated) throw new NotFoundException('Không tìm thấy chủ đề.');

    return updated as AnyDocument;
  }

  /**
   * Xóa topic kèm lesson con, đồng thời trả snapshot lesson để rollback có thể phục hồi đầy đủ.
   */
  private static async deleteTopicWithLessons(
    topicModel: Model<AnyDocument>,
    lessonModel: Model<AnyDocument>,
    id: string,
  ): Promise<AnyDocument> {
    const topic = await this.findTopicOrThrow(topicModel, id);
    const topicObjectId = new Types.ObjectId(id);
    const deletedLessons = await lessonModel
      .find({ topicId: topicObjectId })
      .lean<AnyDocument[]>()
      .exec();

    await lessonModel.deleteMany({ topicId: topicObjectId }).exec();
    await topicModel.findByIdAndDelete(topicObjectId).exec();

    return {
      topic,
      deletedLessons,
      deletedLessonCount: deletedLessons.length,
    };
  }

  private static async findTopic(
    model: Model<AnyDocument>,
    id: string,
  ): Promise<AnyDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return model.findById(id).exec() as Promise<AnyDocument | null>;
  }

  private static async findTopicOrThrow(
    model: Model<AnyDocument>,
    id: string,
  ): Promise<AnyDocument> {
    const topic = await this.findTopic(model, id);
    if (!topic) throw new NotFoundException('Không tìm thấy chủ đề.');
    return topic;
  }

  /**
   * Tìm topic test theo cặp category + topicName khi chưa có target map.
   */
  private static async findTopicTestIdByIdentity(
    model: Model<AnyDocument>,
    category: unknown,
    topicName: unknown,
  ): Promise<string> {
    const normalizedCategory = sanitizeId(category);
    const normalizedTopicName = normalizeQuestionContent(topicName);
    if (!normalizedCategory || !normalizedTopicName) return '';

    const found = await model
      .findOne({
        category: normalizedCategory,
        topicName: { $regex: this.createFlexibleRegex(normalizedTopicName) },
      })
      .sort({ updatedAt: -1 })
      .lean<AnyDocument>()
      .exec();

    return sanitizeId(found?._id);
  }

  private static async restoreTopic(
    model: Model<AnyDocument>,
    id: string,
    snapshot: Record<string, unknown>,
  ): Promise<AnyDocument> {
    const restored = await model
      .findByIdAndUpdate(id, this.extractTopicFields(snapshot), { new: true })
      .exec();
    if (!restored) throw new NotFoundException('Không tìm thấy chủ đề.');
    return restored as AnyDocument;
  }

  /**
   * Phục hồi topic đã xóa và các lesson con từ snapshot rollback.
   */
  private static async recreateTopicWithLessons(
    topicModel: Model<AnyDocument>,
    lessonModel: Model<AnyDocument>,
    id: string,
    snapshot: Record<string, unknown>,
  ): Promise<AnyDocument> {
    const topicObjectId = new Types.ObjectId(id);
    const existing = await topicModel.findById(topicObjectId).exec();
    const topic =
      existing ||
      (await topicModel.create({
        ...this.extractTopicFields(snapshot),
        _id: topicObjectId,
      }));

    const lessons = Array.isArray(snapshot.deletedLessons)
      ? snapshot.deletedLessons
      : [];
    for (const lesson of lessons) {
      await this.restoreLessonSnapshot(lessonModel, lesson, id);
    }

    return topic as AnyDocument;
  }

  private static async restoreLessonSnapshot(
    model: Model<AnyDocument>,
    snapshot: unknown,
    topicId: string,
  ): Promise<void> {
    const data =
      snapshot && typeof snapshot === 'object'
        ? (snapshot as Record<string, unknown>)
        : {};
    const lessonId = sanitizeId(data.id || data._id);
    if (!Types.ObjectId.isValid(lessonId)) return;

    const exists = await model.findById(lessonId).exec();
    if (exists) return;

    await model.create({
      ...this.extractLessonFields(data),
      _id: new Types.ObjectId(lessonId),
      topicId: new Types.ObjectId(topicId),
    });
  }

  private static async removeDeletedLessonMaps(
    targetMapRepository: ChangeTargetMapRepository,
    deleted: AnyDocument,
  ): Promise<void> {
    const lessons = Array.isArray(deleted.deletedLessons)
      ? deleted.deletedLessons
      : [];
    for (const lesson of lessons) {
      const lessonId = sanitizeId((lesson as Record<string, unknown>)?._id);
      if (!lessonId) continue;

      await targetMapRepository.removeByProductionId(
        ChangeModule.LESSON,
        lessonId,
      );
    }
  }

  private static extractTopicFields(
    snapshot: Record<string, unknown>,
  ): Record<string, unknown> {
    return {
      topicName: normalizeQuestionContent(snapshot.topicName),
      category: this.normalizeCategory(snapshot.category),
      description: normalizeMultilineContent(snapshot.description),
    };
  }

  private static extractLessonFields(
    snapshot: Record<string, unknown>,
  ): Record<string, unknown> {
    return {
      lessonName: normalizeQuestionContent(snapshot.lessonName),
      order: Number(snapshot.order || 0),
      category: this.normalizeCategory(snapshot.category),
      description: normalizeMultilineContent(snapshot.description),
      content: String(snapshot.content || ''),
      imageUrl: String(snapshot.imageUrl || ''),
    };
  }

  private static buildLessonSnapshot(value: unknown): Record<string, unknown> {
    const raw = this.toPlainObject(value as AnyDocument);
    const id = sanitizeId(raw.id || raw._id);
    return {
      ...raw,
      id,
      _id: id,
      topicId: sanitizeId(raw.topicId),
      category: sanitizeId(raw.category),
      lessonName: sanitizeId(raw.lessonName),
    };
  }

  private static normalizeCategory(value: unknown): ExamCategory {
    const category = sanitizeId(value);
    if (!Object.values(ExamCategory).includes(category as ExamCategory)) {
      throw new BadRequestException('Category không hợp lệ.');
    }
    return category as ExamCategory;
  }

  private static createFlexibleRegex(value: string): RegExp {
    const escaped = escapeRegex(value.trim()).replace(/\s+/g, '\\s+');
    return new RegExp(`^${escaped}$`, 'i');
  }

  private static requireObjectId(id: string, message: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(message);
    }
  }

  private static toPlainObject(document: AnyDocument): Record<string, unknown> {
    if (document && typeof document.toObject === 'function') {
      return document.toObject({ virtuals: true });
    }
    return { ...(document || {}) };
  }
}
