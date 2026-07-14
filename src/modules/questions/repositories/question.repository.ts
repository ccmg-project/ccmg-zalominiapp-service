import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, UpdateQuery } from 'mongoose';
import { QuestionPayloadNormalizerService } from '../services/question-payload-normalizer.service';
import {
  Question,
  QuestionDocument,
  QuestionLanguage,
  QuestionStatus,
} from '../schemas/question.schema';
import { APPROVAL_PRODUCTION_CONNECTION_NAME } from 'src/modules/approval/public-api';
import { Optional } from '@nestjs/common';
import { ExamCategory } from 'src/modules/exams/public-api';

export interface QuestionFindAllFilter {
  category?: ExamCategory;
  status?: QuestionStatus | string;
  topicNumber?: number;
  keyword?: string;
  excludeIds?: string[];
}

export interface QuestionDuplicateCandidate {
  _id: Types.ObjectId;
  translations?: Map<string, any> | Record<string, any>;
}

export type QuestionTopicProjection = {
  _id: Types.ObjectId;
  topicNumber?: number | null;
};

export type CourseQuestionProjection = {
  _id: Types.ObjectId;
  correctAnswerId: string;
  translations?: Map<string, unknown> | Record<string, unknown>;
  category: ExamCategory;
  topicNumber?: number | null;
  status: QuestionStatus;
  isLawUpdating?: boolean;
  isPriority?: boolean;
  youtubeUrl?: string;
  lastEditedBy?: Record<string, unknown> | null;
};

@Injectable()
export class QuestionRepository {
  constructor(
    @InjectModel(Question.name)
    private readonly questionModel: Model<QuestionDocument>,
    private readonly questionPayloadNormalizer: QuestionPayloadNormalizerService,
    @Optional()
    @InjectModel(Question.name, APPROVAL_PRODUCTION_CONNECTION_NAME)
    private readonly productionQuestionModel?: Model<QuestionDocument>,
  ) {}

  public getModel(): Model<QuestionDocument> {
    return this.questionModel;
  }

  /**
   * Tạo mới document câu hỏi bằng schema hiện tại của BE chủ.
   */
  async create(questionData: Partial<Question>): Promise<QuestionDocument> {
    const question = new this.questionModel(questionData);
    return question.save();
  }

  /**
   * Lấy danh sách có phân trang, giữ GET API của BE chủ nhưng bổ sung filter phục vụ admin.
   */
  async findAll(
    filter: QuestionFindAllFilter = {},
    page: number = 1,
    limit: number = 10,
  ): Promise<{ data: QuestionDocument[]; total: number }> {
    const query = this.buildListQuery(filter);
    const skip = (Math.max(page, 1) - 1) * Math.max(limit, 1);

    const [data, total] = await Promise.all([
      this.questionModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Math.max(limit, 1))
        .exec(),
      this.questionModel.countDocuments(query).exec(),
    ]);

    return { data, total };
  }

  /**
   * Tìm theo id để các service dùng chung một nhánh kiểm tra tồn tại.
   */
  async findById(id: string): Promise<QuestionDocument | null> {
    return this.questionModel.findById(id).exec();
  }

  /**
   * Tìm câu hỏi trong đúng danh mục, dùng cho API admin theo category.
   */
  async findByCategoryAndId(
    category: ExamCategory,
    questionId: string,
  ): Promise<QuestionDocument | null> {
    return this.questionModel.findOne({ _id: questionId, category }).exec();
  }

  /**
   * Lấy toàn bộ câu hỏi của một danh mục để giữ tương thích với các module đang gọi nội bộ.
   */
  async findByCategory(category: ExamCategory): Promise<QuestionDocument[]> {
    return this.questionModel.find({ category }).sort({ createdAt: -1 }).exec();
  }

  /**
   * Lấy toàn bộ ngân hàng câu hỏi để export Excel, không phân trang vì đây là luồng tải file.
   */
  async findAllForExport(): Promise<QuestionDocument[]> {
    return this.questionModel
      .find({})
      .sort({ category: 1, topicNumber: 1, createdAt: 1, _id: 1 })
      .exec();
  }

  /**
   * Lấy tập trường tối thiểu để kiểm tra trùng nhanh.
   */
  async findLeanDuplicateCandidatesByCategory(
    category: ExamCategory,
    excludeId?: string,
  ): Promise<any[]> {
    const query: Record<string, any> = {
      category,
      status: { $ne: QuestionStatus.INACTIVE },
    };

    if (excludeId && Types.ObjectId.isValid(excludeId)) {
      query._id = { $ne: new Types.ObjectId(excludeId) };
    }

    return this.questionModel
      .find(query)
      .select({
        _id: 1,
        translations: 1,
        correctAnswerId: 1,
        isLawUpdating: 1,
        isPriority: 1,
        status: 1,
      })
      .lean()
      .exec();
  }

  /**
   * Lấy nhiều câu hỏi theo danh sách id đã khử trùng lặp.
   */
  async findByIds(questionIds: string[]): Promise<QuestionDocument[]> {
    return this.questionModel
      .find({ _id: { $in: questionIds.map((id) => new Types.ObjectId(id)) } })
      .exec();
  }

  async findByObjectIds(
    questionIds: Types.ObjectId[],
  ): Promise<QuestionDocument[]> {
    return this.questionModel.find({ _id: { $in: questionIds } }).exec();
  }

  async findByCourseId(courseId: string): Promise<CourseQuestionProjection[]> {
    return this.questionModel
      .find({ courseId: new Types.ObjectId(courseId) })
      .lean<CourseQuestionProjection[]>()
      .exec();
  }

  async pickRandomActiveIdsByTopics(
    category: ExamCategory,
    topicNumbers: number[],
    count: number,
    excludeIds: Types.ObjectId[],
    language?: QuestionLanguage,
  ): Promise<Types.ObjectId[]> {
    const questions = await this.questionModel
      .aggregate<{ _id: Types.ObjectId }>([
        {
          $match: {
            category,
            status: QuestionStatus.ACTIVE,
            topicNumber: { $in: topicNumbers },
            _id: { $nin: excludeIds },
            ...this.buildLanguageFilter(language),
          },
        },
        { $sample: { size: count } },
        { $project: { _id: 1 } },
      ])
      .exec();

    return questions.map((question) => question._id);
  }

  async findActiveTopicsByIds(
    category: ExamCategory,
    questionIds: Types.ObjectId[],
  ): Promise<QuestionTopicProjection[]> {
    return this.questionModel
      .find({
        _id: { $in: questionIds },
        category,
        status: QuestionStatus.ACTIVE,
      })
      .select('_id topicNumber')
      .lean<QuestionTopicProjection[]>()
      .exec();
  }

  async findActiveByCategoryAndTopics(
    category: ExamCategory,
    topicNumbers: number[],
  ): Promise<any[]> {
    return this.questionModel
      .find({
        category,
        status: QuestionStatus.ACTIVE,
        topicNumber: { $in: topicNumbers },
      })
      .select('_id content topicNumber translations')
      .lean()
      .exec();
  }

  async findByIdsInCategory(
    questionIds: string[],
    category: ExamCategory,
  ): Promise<any[]> {
    return this.questionModel
      .find({
        _id: {
          $in: questionIds.map((questionId) => new Types.ObjectId(questionId)),
        },
        category,
      })
      .lean()
      .exec();
  }

  /**
   * Lấy ứng viên từ production database (nếu có) để đối chiếu lệch pha.
   */
  async findLeanDuplicateCandidatesInProductionByCategory(
    category: ExamCategory,
  ): Promise<QuestionDuplicateCandidate[]> {
    if (!this.productionQuestionModel) return [];

    const query: Record<string, any> = {
      category,
      status: { $ne: QuestionStatus.INACTIVE },
    };

    return this.productionQuestionModel
      .find(query)
      .select({
        _id: 1,
        translations: 1,
        correctAnswerId: 1,
        isLawUpdating: 1,
        isPriority: 1,
        status: 1,
      })
      .lean<QuestionDuplicateCandidate[]>()
      .exec();
  }

  /**
   * Lấy ngẫu nhiên n câu hỏi theo danh mục, phục vụ các luồng tạo đề tự động.
   */
  async findRandomByCategory(
    category: ExamCategory,
    limit: number,
  ): Promise<QuestionDocument[]> {
    return this.questionModel
      .aggregate([{ $match: { category } }, { $sample: { size: limit } }])
      .exec();
  }

  /**
   * Lấy ngẫu nhiên n câu hỏi theo chuyên đề cho luồng luyện thi hiện tại.
   */
  async findRandomByTopicNumber(
    topicNumber: number,
    limit: number,
  ): Promise<QuestionDocument[]> {
    return this.questionModel
      .aggregate([
        { $match: { topicNumber, status: QuestionStatus.ACTIVE } },
        { $sample: { size: limit } },
      ])
      .exec();
  }

  /**
   * Tìm kiếm full-text theo nội dung, giữ lại cho các module cũ đang phụ thuộc.
   */
  async search(keyword: string): Promise<QuestionDocument[]> {
    return this.questionModel.find({ $text: { $search: keyword } }).exec();
  }

  /**
   * Cập nhật theo id và trả document mới nhất.
   */
  async update(
    id: string,
    updateData: UpdateQuery<Question>,
  ): Promise<QuestionDocument | null> {
    return this.questionModel
      .findByIdAndUpdate(id, updateData, { new: true })
      .exec();
  }

  /**
   * Cập nhật nhiều câu hỏi cùng lúc cho các thao tác bulk.
   */
  async updateManyByIds(
    questionIds: string[],
    updateData: UpdateQuery<Question>,
  ): Promise<number> {
    const result = await this.questionModel
      .updateMany(
        { _id: { $in: questionIds.map((id) => new Types.ObjectId(id)) } },
        updateData,
      )
      .exec();

    return result.modifiedCount ?? 0;
  }

  /**
   * Xóa một câu hỏi theo id.
   */
  async delete(id: string): Promise<QuestionDocument | null> {
    return this.questionModel.findByIdAndDelete(id).exec();
  }

  /**
   * Xóa nhiều câu hỏi theo danh sách id đã kiểm tra hợp lệ.
   */
  async deleteManyByIds(questionIds: string[]): Promise<number> {
    const result = await this.questionModel
      .deleteMany({
        _id: { $in: questionIds.map((id) => new Types.ObjectId(id)) },
      })
      .exec();

    return result.deletedCount ?? 0;
  }

  async findReferencedAudioKeys(candidateKeys: string[]): Promise<Set<string>> {
    const normalizedKeys = this.normalizeAudioKeys(candidateKeys);
    const candidateKeySet = new Set(normalizedKeys);
    const referencedKeys = new Set<string>();
    if (!normalizedKeys.length) return referencedKeys;

    const questions = await this.questionModel
      .find({
        $or: [
          { audioKey: { $in: normalizedKeys } },
          { 'options.audioKey': { $in: normalizedKeys } },
          { 'translations.vi.audioKey': { $in: normalizedKeys } },
          { 'translations.vi.answers.audioKey': { $in: normalizedKeys } },
          { 'translations.en.audioKey': { $in: normalizedKeys } },
          { 'translations.en.answers.audioKey': { $in: normalizedKeys } },
          { 'translations.th.audioKey': { $in: normalizedKeys } },
          { 'translations.th.answers.audioKey': { $in: normalizedKeys } },
          { 'translations.ko.audioKey': { $in: normalizedKeys } },
          { 'translations.ko.answers.audioKey': { $in: normalizedKeys } },
          { 'translations.zh.audioKey': { $in: normalizedKeys } },
          { 'translations.zh.answers.audioKey': { $in: normalizedKeys } },
        ],
      })
      .select({
        audioKey: 1,
        'options.audioKey': 1,
        translations: 1,
      })
      .lean()
      .exec();

    for (const question of questions as any[]) {
      this.questionPayloadNormalizer
        .collectAudioKeys(question)
        .forEach((key) => {
          if (candidateKeySet.has(key)) referencedKeys.add(key);
        });
    }

    return referencedKeys;
  }

  async countAll(): Promise<number> {
    return this.questionModel.countDocuments({}).exec();
  }

  async forEachAnnotationTarget(
    onTarget: (doc: any) => Promise<void> | void,
    batchSize = 200,
  ): Promise<void> {
    const cursor = this.questionModel
      .find({}, '_id translations')
      .sort({ _id: 1 })
      .lean()
      .cursor({ batchSize });

    for await (const doc of cursor) {
      await onTarget(doc);
    }
  }

  async findAnnotationCleanupTargets(
    dictionaryId: string,
    markerRegex: RegExp,
  ): Promise<any[]> {
    return this.questionModel
      .find(
        {
          $or: [
            { 'translations.vi.annotations.dictionaryId': dictionaryId },
            { 'translations.en.annotations.dictionaryId': dictionaryId },
            { 'translations.vi.content': { $regex: markerRegex } },
            { 'translations.vi.explanation': { $regex: markerRegex } },
            { 'translations.vi.answers.text': { $regex: markerRegex } },
            { 'translations.en.content': { $regex: markerRegex } },
            { 'translations.en.explanation': { $regex: markerRegex } },
            { 'translations.en.answers.text': { $regex: markerRegex } },
          ],
        },
        '_id translations',
      )
      .lean()
      .exec();
  }

  async bulkWriteAnnotationUpdates(ops: any[]): Promise<void> {
    if (ops.length === 0) return;
    await this.questionModel.bulkWrite(ops, { ordered: false });
  }

  /**
   * Tạo query list tập trung để tránh controller/service tự ghép điều kiện Mongo.
   */
  private buildListQuery(filter: QuestionFindAllFilter): Record<string, any> {
    const query: Record<string, any> = {};

    if (filter.category) query.category = filter.category;
    if (filter.status) query.status = filter.status;
    if (Number.isInteger(filter.topicNumber)) {
      query.topicNumber = filter.topicNumber;
    }
    if (filter.keyword?.trim()) {
      query.$text = { $search: filter.keyword.trim() };
    }

    return query;
  }

  private buildLanguageFilter(language?: QuestionLanguage) {
    if (!language) return {};

    return {
      [`translations.${language}.content`]: {
        $exists: true,
        $ne: '',
      },
    };
  }

  private normalizeAudioKeys(keys: string[]): string[] {
    return Array.from(
      new Set(
        keys
          .map((key) => this.questionPayloadNormalizer.normalizeAudioKey(key))
          .filter(Boolean),
      ),
    );
  }
}
