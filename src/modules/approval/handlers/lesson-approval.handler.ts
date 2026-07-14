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
  normalizeHtmlContent,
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

type LessonApprovalPayload = Record<string, unknown>;
type AnyDocument = Record<string, unknown> & {
  _id?: unknown;
  toObject?: (options?: Record<string, unknown>) => Record<string, unknown>;
};

@Injectable()
export class LessonApprovalHandler
  extends GenericCrudApprovalHandler<LessonApprovalPayload, AnyDocument>
  implements OnApplicationBootstrap
{
  constructor(
    @InjectModel(LESSON_MODEL_NAME)
    testLessonModel: Model<AnyDocument>,
    @InjectModel(TOPIC_MODEL_NAME)
    testTopicModel: Model<AnyDocument>,
    @InjectModel(LESSON_MODEL_NAME, APPROVAL_PRODUCTION_CONNECTION_NAME)
    productionLessonModel: Model<AnyDocument>,
    @InjectModel(TOPIC_MODEL_NAME, APPROVAL_PRODUCTION_CONNECTION_NAME)
    productionTopicModel: Model<AnyDocument>,
    private readonly targetMapRepository: ChangeTargetMapRepository,
    private readonly targetResolver: ApprovalTargetResolverService,
    private readonly productionTargetResolver: ApprovalProductionTargetResolverService,
    private readonly registry: ApprovalModuleRegistryService,
  ) {
    super({
      module: ChangeModule.LESSON,
      label: 'bài học',
      normalizePayload: (payload) =>
        LessonApprovalHandler.normalizePayload(payload),
      buildSnapshot: (document) =>
        LessonApprovalHandler.buildSnapshot(document),
      validateCreate: async (payload) => {
        await LessonApprovalHandler.mapTopicForTest(
          testTopicModel,
          productionTopicModel,
          targetMapRepository,
          targetResolver,
          payload,
        );
        await LessonApprovalHandler.validateCreatePayload(
          testTopicModel,
          testLessonModel,
          payload,
        );
      },
      validateUpdate: async (id, payload) => {
        LessonApprovalHandler.requireObjectId(id, 'ID bài học không hợp lệ.');
        if (!Object.keys(payload).length) {
          throw new BadRequestException('Không có dữ liệu bài học cần xử lý.');
        }

        const current = await LessonApprovalHandler.findLessonOrThrow(
          testLessonModel,
          id,
        );
        await LessonApprovalHandler.mapTopicForTest(
          testTopicModel,
          productionTopicModel,
          targetMapRepository,
          targetResolver,
          payload,
          current,
        );
        await LessonApprovalHandler.validateUpdatePayload(
          testTopicModel,
          testLessonModel,
          id,
          current,
          payload,
        );
      },
      validateDelete: async (id) => {
        LessonApprovalHandler.requireObjectId(id, 'ID bài học không hợp lệ.');
        await LessonApprovalHandler.findLessonOrThrow(testLessonModel, id);
      },
      createTest: (payload) =>
        LessonApprovalHandler.createLesson(testLessonModel, payload),
      updateTest: (id, payload) =>
        LessonApprovalHandler.updateLesson(testLessonModel, id, payload),
      deleteTest: (id) =>
        LessonApprovalHandler.deleteLesson(testLessonModel, id),
      createProduction: async (payload) => {
        const mappedPayload = await LessonApprovalHandler.mapTopicForProduction(
          productionTopicModel,
          targetMapRepository,
          payload,
          true,
        );
        await LessonApprovalHandler.validateCreatePayload(
          productionTopicModel,
          productionLessonModel,
          mappedPayload,
        );
        return LessonApprovalHandler.createLesson(
          productionLessonModel,
          mappedPayload,
        );
      },
      updateProduction: async (id, payload) => {
        const current = await LessonApprovalHandler.findLessonOrThrow(
          productionLessonModel,
          id,
        );
        const mappedPayload = await LessonApprovalHandler.mapTopicForProduction(
          productionTopicModel,
          targetMapRepository,
          payload,
          false,
        );
        await LessonApprovalHandler.validateUpdatePayload(
          productionTopicModel,
          productionLessonModel,
          id,
          current,
          mappedPayload,
        );
        return LessonApprovalHandler.updateLesson(
          productionLessonModel,
          id,
          mappedPayload,
        );
      },
      deleteProduction: (id) =>
        LessonApprovalHandler.deleteLesson(productionLessonModel, id),
      findTestById: (id) =>
        LessonApprovalHandler.findLesson(testLessonModel, id),
      findProductionById: (id) =>
        LessonApprovalHandler.findLesson(productionLessonModel, id),
      resolveTestTargetId: (id, context) =>
        LessonApprovalHandler.resolveLessonTestTargetId(
          testLessonModel,
          testTopicModel,
          productionLessonModel,
          productionTopicModel,
          targetMapRepository,
          targetResolver,
          id,
          context.payload,
        ),
      restoreTest: (id, snapshot) =>
        LessonApprovalHandler.restoreLesson(testLessonModel, id, snapshot),
      recreateTest: (id, snapshot) =>
        LessonApprovalHandler.recreateLesson(testLessonModel, id, snapshot),
      resolveProductionId: (testTargetId) =>
        targetMapRepository.findProductionId(ChangeModule.LESSON, testTargetId),
      resolveProductionTargetId: ({ changeRequest, targetId, testTargetId }) =>
        productionTargetResolver.resolveProductionTargetId({
          module: ChangeModule.LESSON,
          label: 'bài học',
          targetId,
          testTargetId,
          sourceRequestId: changeRequest.requestId,
          findProductionById: (id) =>
            LessonApprovalHandler.findLesson(productionLessonModel, id),
          findProductionByPayload: async () => {
            const snapshot =
              changeRequest.preview?.after || changeRequest.preview?.before;
            const productionTopicId =
              await LessonApprovalHandler.resolveTopicProductionId(
                productionTopicModel,
                targetMapRepository,
                snapshot?.topicId,
              );
            return LessonApprovalHandler.findLessonTestIdByIdentity(
              productionLessonModel,
              productionTopicId,
              snapshot?.lessonName,
              snapshot?.order,
            );
          },
        }),
      saveTargetMap: (input) =>
        targetMapRepository.upsert({
          module: ChangeModule.LESSON,
          ...input,
        }),
      removeTargetMap: (productionTargetId) =>
        targetMapRepository.removeByProductionId(
          ChangeModule.LESSON,
          productionTargetId,
        ),
    });
  }

  /**
   * Đăng ký handler lesson vào approval core khi các model đã sẵn sàng.
   */
  onApplicationBootstrap(): void {
    this.registry.register(this);
  }

  /**
   * Chuẩn hóa payload theo schema lesson, giữ topicId dạng string để preview dễ đọc.
   */
  private static normalizePayload(
    payload: LessonApprovalPayload,
  ): Record<string, unknown> {
    const source = payload && typeof payload === 'object' ? payload : {};
    const data: Record<string, unknown> = {};

    if (Object.prototype.hasOwnProperty.call(source, 'lessonName')) {
      data.lessonName = normalizeQuestionContent(source.lessonName);
    }
    if (Object.prototype.hasOwnProperty.call(source, 'order')) {
      data.order = this.normalizeOrder(source.order);
    }
    if (Object.prototype.hasOwnProperty.call(source, 'topicId')) {
      data.topicId = this.requireObjectIdValue(
        source.topicId,
        'ID chủ đề không hợp lệ.',
      );
    }
    if (Object.prototype.hasOwnProperty.call(source, 'category')) {
      data.category = this.normalizeCategory(source.category);
    }
    if (Object.prototype.hasOwnProperty.call(source, 'description')) {
      data.description = normalizeMultilineContent(source.description);
    }
    if (Object.prototype.hasOwnProperty.call(source, 'content')) {
      data.content = normalizeHtmlContent(source.content);
    }
    if (Object.prototype.hasOwnProperty.call(source, 'imageUrl')) {
      data.imageUrl = sanitizeId(source.imageUrl);
    }

    return data;
  }

  /**
   * Tạo snapshot nhất quán để preview, rollback và apply cùng sử dụng.
   */
  private static buildSnapshot(document: AnyDocument): Record<string, unknown> {
    const raw = this.toPlainObject(document);
    const id = sanitizeId(raw.id || raw._id);

    return {
      ...raw,
      id,
      _id: id,
      topicId: sanitizeId(raw.topicId),
      category: sanitizeId(raw.category),
      lessonName: sanitizeId(raw.lessonName),
      description: sanitizeId(raw.description),
      content: String(raw.content || ''),
      imageUrl: String(raw.imageUrl || ''),
    };
  }

  private static async validateCreatePayload(
    topicModel: Model<AnyDocument>,
    lessonModel: Model<AnyDocument>,
    payload: Record<string, unknown>,
  ): Promise<void> {
    this.assertRequiredLessonPayload(payload);
    await this.ensureTopicExists(topicModel, payload.topicId, payload.category);
    await this.ensureUniqueLessonName(lessonModel, payload);
    await this.ensureUniqueLessonOrder(lessonModel, payload);
  }

  private static async validateUpdatePayload(
    topicModel: Model<AnyDocument>,
    lessonModel: Model<AnyDocument>,
    id: string,
    current: AnyDocument,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const topicId = sanitizeId(payload.topicId || current.topicId);
    const category = sanitizeId(payload.category || current.category);
    await this.ensureTopicExists(topicModel, topicId, category);

    const nextPayload = { ...payload, topicId };
    await this.ensureUniqueLessonName(lessonModel, nextPayload, id);
    await this.ensureUniqueLessonOrder(lessonModel, nextPayload, id);
  }

  /**
   * Ánh xạ topicId từ DB test sang production trước khi apply lesson.
   */
  private static async mapTopicForProduction(
    productionTopicModel: Model<AnyDocument>,
    targetMapRepository: ChangeTargetMapRepository,
    payload: Record<string, unknown>,
    isCreate: boolean,
  ): Promise<Record<string, unknown>> {
    if (!Object.prototype.hasOwnProperty.call(payload, 'topicId')) {
      if (isCreate) {
        throw new BadRequestException('Thiếu topicId khi tạo bài học.');
      }
      return payload;
    }

    const testTopicId = sanitizeId(payload.topicId);
    const mappedTopicId = await targetMapRepository.findProductionId(
      ChangeModule.TOPIC,
      testTopicId,
    );
    const productionTopicId = mappedTopicId || testTopicId;
    const exists = await productionTopicModel.exists({
      _id: new Types.ObjectId(productionTopicId),
    });
    if (!exists) {
      throw new BadRequestException(
        'Không tìm thấy chủ đề production tương ứng cho bài học.',
      );
    }

    return { ...payload, topicId: productionTopicId };
  }

  /**
   * Ánh xạ topicId từ production sang test trước khi stage lesson trên DB test.
   */
  private static async mapTopicForTest(
    testTopicModel: Model<AnyDocument>,
    productionTopicModel: Model<AnyDocument>,
    targetMapRepository: ChangeTargetMapRepository,
    targetResolver: ApprovalTargetResolverService,
    payload: Record<string, unknown>,
    current?: AnyDocument,
  ): Promise<void> {
    if (!Object.prototype.hasOwnProperty.call(payload, 'topicId')) {
      void current;
      return;
    }

    const testTopicId = await this.resolveTopicTestIdByAnySource(
      testTopicModel,
      productionTopicModel,
      targetResolver,
      payload.topicId,
    );
    if (!testTopicId) {
      throw new BadRequestException(
        'Không tìm thấy chủ đề test tương ứng cho bài học.',
      );
    }

    payload.topicId = testTopicId;
  }

  private static assertRequiredLessonPayload(
    payload: Record<string, unknown>,
  ): void {
    if (!sanitizeId(payload.lessonName)) {
      throw new BadRequestException('Tên bài học không được để trống.');
    }
    if (!sanitizeId(payload.topicId)) {
      throw new BadRequestException('Thiếu topicId khi tạo bài học.');
    }
    if (!sanitizeId(payload.category)) {
      throw new BadRequestException('Category không được để trống.');
    }
    if (!String(payload.content || '').trim()) {
      throw new BadRequestException('Nội dung bài học không được để trống.');
    }
    if (!String(payload.imageUrl || '').trim()) {
      throw new BadRequestException('Ảnh bài học không được để trống.');
    }
  }

  private static async ensureTopicExists(
    topicModel: Model<AnyDocument>,
    topicId: unknown,
    category: unknown,
  ): Promise<void> {
    const normalizedTopicId = this.requireObjectIdValue(
      topicId,
      'ID chủ đề không hợp lệ.',
    );
    const normalizedCategory = this.normalizeCategory(category);
    const topic = await topicModel
      .findOne({
        _id: new Types.ObjectId(normalizedTopicId),
        category: normalizedCategory,
      })
      .exec();
    if (!topic) {
      throw new NotFoundException('Không tìm thấy chủ đề.');
    }
  }

  private static async ensureUniqueLessonName(
    model: Model<AnyDocument>,
    payload: Record<string, unknown>,
    excludeId = '',
  ): Promise<void> {
    const lessonName = sanitizeId(payload.lessonName);
    if (!lessonName) return;

    const topicId = this.requireObjectIdValue(
      payload.topicId,
      'ID chủ đề không hợp lệ.',
    );
    const filter: Record<string, unknown> = {
      topicId: new Types.ObjectId(topicId),
      lessonName: { $regex: this.createFlexibleRegex(lessonName) },
    };
    if (excludeId) {
      filter._id = { $ne: new Types.ObjectId(excludeId) };
    }

    if (await model.exists(filter)) {
      throw new BadRequestException(`Tên bài học "${lessonName}" đã tồn tại.`);
    }
  }

  private static async ensureUniqueLessonOrder(
    model: Model<AnyDocument>,
    payload: Record<string, unknown>,
    excludeId = '',
  ): Promise<void> {
    if (!Object.prototype.hasOwnProperty.call(payload, 'order')) return;

    const topicId = this.requireObjectIdValue(
      payload.topicId,
      'ID chủ đề không hợp lệ.',
    );
    const order = this.normalizeOrder(payload.order);
    const filter: Record<string, unknown> = {
      topicId: new Types.ObjectId(topicId),
      order,
    };
    if (excludeId) {
      filter._id = { $ne: new Types.ObjectId(excludeId) };
    }

    if (await model.exists(filter)) {
      throw new BadRequestException(
        `Thứ tự ${order} đã được sử dụng bởi bài học khác.`,
      );
    }
  }

  private static async createLesson(
    model: Model<AnyDocument>,
    payload: Record<string, unknown>,
  ): Promise<AnyDocument> {
    const persistedPayload = await this.toCreatePayload(model, payload);
    const created = await model.create(persistedPayload);
    return this.findLessonOrThrow(model, sanitizeId(created._id));
  }

  private static async updateLesson(
    model: Model<AnyDocument>,
    id: string,
    payload: Record<string, unknown>,
  ): Promise<AnyDocument> {
    const updated = await model
      .findByIdAndUpdate(id, this.toPersistedPayload(payload), { new: true })
      .exec();
    if (!updated) throw new NotFoundException('Không tìm thấy bài học.');

    return updated as AnyDocument;
  }

  private static async deleteLesson(
    model: Model<AnyDocument>,
    id: string,
  ): Promise<AnyDocument> {
    const deleted = await model.findByIdAndDelete(id).exec();
    if (!deleted) throw new NotFoundException('Không tìm thấy bài học.');
    return deleted as AnyDocument;
  }

  private static async findLesson(
    model: Model<AnyDocument>,
    id: string,
  ): Promise<AnyDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return model.findById(id).exec() as Promise<AnyDocument | null>;
  }

  private static async findLessonOrThrow(
    model: Model<AnyDocument>,
    id: string,
  ): Promise<AnyDocument> {
    const lesson = await this.findLesson(model, id);
    if (!lesson) throw new NotFoundException('Không tìm thấy bài học.');
    return lesson;
  }

  /**
   * Resolve targetId lesson về ID trên DB test để hỗ trợ request gửi ID production hoặc ID đã map.
   */
  private static async resolveLessonTestTargetId(
    testLessonModel: Model<AnyDocument>,
    testTopicModel: Model<AnyDocument>,
    productionLessonModel: Model<AnyDocument>,
    productionTopicModel: Model<AnyDocument>,
    targetMapRepository: ChangeTargetMapRepository,
    targetResolver: ApprovalTargetResolverService,
    targetId: string,
    payload: Record<string, unknown>,
  ): Promise<string> {
    return targetResolver.resolveTestTargetId({
      module: ChangeModule.LESSON,
      targetId,
      invalidIdMessage: 'ID bài học không hợp lệ.',
      findTestById: (id) => this.findLesson(testLessonModel, id),
      findProductionById: (id) => this.findLesson(productionLessonModel, id),
      findTestByPayload: async () => {
        const payloadTopicId = await this.resolveTopicTestIdByAnySource(
          testTopicModel,
          productionTopicModel,
          targetResolver,
          payload.topicId,
        );
        return this.findLessonTestIdByIdentity(
          testLessonModel,
          payloadTopicId,
          payload.lessonName,
          payload.order,
        );
      },
      findTestByProduction: async (productionLesson) => {
        const productionSnapshot = this.buildSnapshot(productionLesson);
        const mappedTopicId = await this.resolveTopicTestIdByAnySource(
          testTopicModel,
          productionTopicModel,
          targetResolver,
          productionSnapshot.topicId,
        );
        return this.findLessonTestIdByIdentity(
          testLessonModel,
          mappedTopicId,
          productionSnapshot.lessonName,
          productionSnapshot.order,
        );
      },
    });
  }

  /**
   * Resolve topicId về ID topic trên DB test bằng direct id, target map hoặc tên topic production.
   */
  private static async resolveTopicTestIdByAnySource(
    testTopicModel: Model<AnyDocument>,
    productionTopicModel: Model<AnyDocument>,
    targetResolver: ApprovalTargetResolverService,
    topicId: unknown,
  ): Promise<string> {
    return targetResolver.resolveRelatedTestId({
      module: ChangeModule.TOPIC,
      targetId: topicId,
      findTestById: async (id) =>
        (await testTopicModel.exists({ _id: new Types.ObjectId(id) }))
          ? ({ _id: id } as AnyDocument)
          : null,
      findProductionById: (id) =>
        productionTopicModel.findById(id).lean<AnyDocument>().exec(),
      findTestByProduction: (productionTopic) =>
        this.findTopicTestIdByIdentity(
          testTopicModel,
          productionTopic?.category,
          productionTopic?.topicName,
        ),
    });
  }

  /**
   * Tìm topic test theo cặp category + topicName khi chưa có target map.
   */
  /**
   * Resolve topicId sang production để tìm lesson production theo cùng ngữ cảnh topic.
   */
  private static async resolveTopicProductionId(
    productionTopicModel: Model<AnyDocument>,
    targetMapRepository: ChangeTargetMapRepository,
    topicId: unknown,
  ): Promise<string> {
    const sourceTopicId = sanitizeId(topicId);
    if (!Types.ObjectId.isValid(sourceTopicId)) return '';

    const mappedTopicId = await targetMapRepository.findProductionId(
      ChangeModule.TOPIC,
      sourceTopicId,
    );
    const productionTopicId = mappedTopicId || sourceTopicId;
    const exists = await productionTopicModel.exists({
      _id: new Types.ObjectId(productionTopicId),
    });

    return exists ? productionTopicId : '';
  }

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

  /**
   * Tìm lesson test theo topic + tên hoặc topic + order khi chưa có target map.
   */
  private static async findLessonTestIdByIdentity(
    model: Model<AnyDocument>,
    topicId: unknown,
    lessonName: unknown,
    order: unknown,
  ): Promise<string> {
    const normalizedTopicId = sanitizeId(topicId);
    if (!Types.ObjectId.isValid(normalizedTopicId)) return '';

    const normalizedLessonName = normalizeQuestionContent(lessonName);
    if (normalizedLessonName) {
      const foundByName = await model
        .findOne({
          topicId: new Types.ObjectId(normalizedTopicId),
          lessonName: {
            $regex: this.createFlexibleRegex(normalizedLessonName),
          },
        })
        .sort({ updatedAt: -1 })
        .lean<AnyDocument>()
        .exec();
      if (foundByName) return sanitizeId(foundByName._id);
    }

    const normalizedOrder = Number(order);
    if (Number.isInteger(normalizedOrder) && normalizedOrder >= 1) {
      const foundByOrder = await model
        .findOne({
          topicId: new Types.ObjectId(normalizedTopicId),
          order: normalizedOrder,
        })
        .sort({ updatedAt: -1 })
        .lean<AnyDocument>()
        .exec();
      if (foundByOrder) return sanitizeId(foundByOrder._id);
    }

    return '';
  }

  private static async restoreLesson(
    model: Model<AnyDocument>,
    id: string,
    snapshot: Record<string, unknown>,
  ): Promise<AnyDocument> {
    const restored = await model
      .findByIdAndUpdate(id, this.toPersistedPayload(snapshot), { new: true })
      .exec();
    if (!restored) throw new NotFoundException('Không tìm thấy bài học.');
    return restored as AnyDocument;
  }

  private static async recreateLesson(
    model: Model<AnyDocument>,
    id: string,
    snapshot: Record<string, unknown>,
  ): Promise<AnyDocument> {
    const existing = await model.findById(id).exec();
    if (existing) return existing as AnyDocument;

    const created = await model.create({
      ...this.toPersistedPayload(snapshot),
      _id: new Types.ObjectId(id),
    });
    return created as AnyDocument;
  }

  /**
   * Chuyển payload/snapshot sang dữ liệu có thể lưu, tránh ghi metadata vào MongoDB.
   */
  private static toPersistedPayload(
    payload: Record<string, unknown>,
  ): Record<string, unknown> {
    const data: Record<string, unknown> = {};
    const allowedFields = [
      'lessonName',
      'order',
      'topicId',
      'category',
      'description',
      'content',
      'imageUrl',
    ];

    for (const field of allowedFields) {
      if (!Object.prototype.hasOwnProperty.call(payload, field)) continue;
      data[field] = payload[field];
    }

    if (data.topicId) {
      data.topicId = new Types.ObjectId(sanitizeId(data.topicId));
    }

    return data;
  }

  /**
   * Tự sinh order khi request approval được tạo trực tiếp, giữ hành vi giống API bài học.
   */
  private static async toCreatePayload(
    model: Model<AnyDocument>,
    payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const data = this.toPersistedPayload(payload);
    if (data.order !== undefined) return data;

    const topicId = this.requireObjectIdValue(
      data.topicId,
      'ID chủ đề không hợp lệ.',
    );
    const lastLesson = await model
      .findOne({ topicId: new Types.ObjectId(topicId) }, { order: 1 })
      .sort({ order: -1 })
      .lean<{ order?: number }>()
      .exec();
    data.order = Number.isInteger(lastLesson?.order)
      ? Number(lastLesson?.order) + 1
      : 1;

    return data;
  }

  private static normalizeCategory(value: unknown): ExamCategory {
    const category = sanitizeId(value);
    if (!Object.values(ExamCategory).includes(category as ExamCategory)) {
      throw new BadRequestException('Category không hợp lệ.');
    }
    return category as ExamCategory;
  }

  private static normalizeOrder(value: unknown): number {
    const order = Number.parseInt(String(value), 10);
    if (!Number.isInteger(order) || order < 0) {
      throw new BadRequestException(
        'Thứ tự bài học phải là số nguyên không âm.',
      );
    }
    return order;
  }

  private static requireObjectIdValue(value: unknown, message: string): string {
    const id = sanitizeId(value);
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(message);
    }
    return id;
  }

  private static requireObjectId(id: string, message: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(message);
    }
  }

  private static createFlexibleRegex(value: string): RegExp {
    const escaped = escapeRegex(value.trim()).replace(/\s+/g, '\\s+');
    return new RegExp(`^${escaped}$`, 'i');
  }

  private static toPlainObject(document: AnyDocument): Record<string, unknown> {
    if (document && typeof document.toObject === 'function') {
      return document.toObject({ virtuals: true });
    }
    return { ...(document || {}) };
  }
}
