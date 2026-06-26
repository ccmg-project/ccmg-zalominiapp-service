import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Dictionary, DictionaryDocument } from '../schemas/dictionary.schema';
import { escapeRegex } from '../../../common/utils/text-sanitizer.util';

export interface PaginatedDictionaries {
  data: DictionaryDocument[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface DictionaryQuery {
  page?: number;
  limit?: number;
  search?: string;
}

@Injectable()
export class DictionaryRepository {
  constructor(
    @InjectModel(Dictionary.name)
    private readonly dictionaryModel: Model<DictionaryDocument>,
  ) {}

  /**
   * Tìm kiếm và phân trang danh sách thuật ngữ cho màn quản trị.
   */
  async findAll(query: DictionaryQuery = {}): Promise<PaginatedDictionaries> {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const skip = (page - 1) * limit;
    const filter = this.buildSearchFilter(query.search);

    const [data, total] = await Promise.all([
      this.dictionaryModel
        .find(filter)
        .sort({ updatedAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.dictionaryModel.countDocuments(filter),
    ]);

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Lấy toàn bộ thuật ngữ theo danh sách id để chạy auto annotate theo lô.
   */
  async findByIds(ids: string[]): Promise<DictionaryDocument[]> {
    return this.dictionaryModel.find({ _id: { $in: ids } }).exec();
  }

  /**
   * Lấy các thuật ngữ đang bật auto annotate cho quá trình quét toàn bộ.
   */
  async findAutoAnnotateEnabled(): Promise<DictionaryDocument[]> {
    return this.dictionaryModel.find({ autoAnnotateEnabled: true }).exec();
  }

  /**
   * Lấy toàn bộ thuật ngữ tối thiểu để dựng map so trùng khi import.
   */
  async findForImportDuplicateMap(): Promise<DictionaryDocument[]> {
    return this.dictionaryModel
      .find({}, '_id translations updatedAt')
      .sort({ updatedAt: -1 })
      .exec();
  }

  /**
   * Lấy chi tiết một thuật ngữ theo id.
   */
  async findById(id: string): Promise<DictionaryDocument | null> {
    return this.dictionaryModel.findById(id).exec();
  }

  /**
   * Kiểm tra thuật ngữ trùng theo regex linh hoạt khoảng trắng và không phân biệt hoa/thường.
   * Do thuật ngữ giờ nằm trong translations, ta kiểm tra trên tất cả các ngôn ngữ (vi, en...)
   */
  async existsByTerm(term: string, excludeId?: string): Promise<boolean> {
    const escaped = escapeRegex(term.trim()).replace(/\s+/g, '\\s+');
    const termRegex = new RegExp(`^${escaped}$`, 'i');
    
    // Tìm kiếm trong tất cả các key của translations (vi, en...)
    const query: Record<string, unknown> = {
      $or: [
        { 'translations.vi.term': { $regex: termRegex } },
        { 'translations.en.term': { $regex: termRegex } },
      ]
    };
    if (excludeId) {
      query._id = { $ne: excludeId };
    }

    const exists = await this.dictionaryModel.exists(query);
    return Boolean(exists);
  }

  /**
   * Tạo thuật ngữ mới.
   */
  async create(payload: Partial<Dictionary>): Promise<DictionaryDocument> {
    return this.dictionaryModel.create(payload);
  }

  /**
   * Cập nhật một thuật ngữ và trả về bản ghi sau cập nhật.
   */
  async updateById(
    id: string,
    payload: Partial<Dictionary>,
  ): Promise<DictionaryDocument | null> {
    return this.dictionaryModel
      .findByIdAndUpdate(id, payload, {
        new: true,
        runValidators: true,
      })
      .exec();
  }

  /**
   * Bật/tắt auto annotate theo danh sách id.
   */
  async updateAutoAnnotateByIds(
    ids: string[],
    enabled: boolean,
  ): Promise<number> {
    const result = await this.dictionaryModel.updateMany(
      { _id: { $in: ids } },
      { $set: { autoAnnotateEnabled: enabled } },
    );
    return result.modifiedCount || 0;
  }

  /**
   * Xóa thuật ngữ theo id và trả lại document đã xóa để cleanup annotation.
   */
  async deleteById(id: string): Promise<DictionaryDocument | null> {
    return this.dictionaryModel.findByIdAndDelete(id).exec();
  }

  /**
   * Tạo filter tìm kiếm theo thuật ngữ hoặc định nghĩa.
   * Tìm kiếm xuyên suốt các ngôn ngữ (vi, en...) trong translations.
   */
  private buildSearchFilter(search?: string): Record<string, unknown> {
    const normalizedSearch = String(search || '').trim();
    if (!normalizedSearch) return {};

    const escaped = escapeRegex(normalizedSearch).replace(/\s+/g, '\\s+');
    const searchRegex = new RegExp(escaped, 'i');
    return {
      $or: [
        { 'translations.vi.term': { $regex: searchRegex } },
        { 'translations.vi.definition': { $regex: searchRegex } },
        { 'translations.en.term': { $regex: searchRegex } },
        { 'translations.en.definition': { $regex: searchRegex } },
      ],
    };
  }
}
