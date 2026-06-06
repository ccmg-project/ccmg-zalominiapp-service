import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  TtsAbbreviation,
  TtsAbbreviationDocument,
} from '../schemas/tts-abbreviation.schema';

@Injectable()
export class TtsAbbreviationRepository {
  constructor(
    @InjectModel(TtsAbbreviation.name)
    private readonly ttsAbbreviationModel: Model<TtsAbbreviationDocument>,
  ) {}

  /**
   * Lấy danh sách cấu hình TTS, có thể ẩn bản ghi không còn hoạt động.
   */
  async findAll(includeInactive = true): Promise<TtsAbbreviationDocument[]> {
    const query = includeInactive ? {} : { isActive: true };
    return this.ttsAbbreviationModel
      .find(query)
      .sort({ priority: -1, abbreviation: 1, updatedAt: -1 })
      .exec();
  }

  /**
   * Lấy các cấu hình đang hoạt động để thay thế text trước khi gọi provider TTS.
   */
  async findActive(): Promise<TtsAbbreviationDocument[]> {
    return this.ttsAbbreviationModel
      .find({ isActive: true })
      .sort({ priority: -1, abbreviation: 1, updatedAt: -1 })
      .exec();
  }

  /**
   * Tìm cấu hình theo id phục vụ đọc chi tiết, cập nhật và xóa.
   */
  async findById(id: string): Promise<TtsAbbreviationDocument | null> {
    return this.ttsAbbreviationModel.findById(id).exec();
  }

  /**
   * Kiểm tra trùng khóa viết tắt đã chuẩn hóa, hỗ trợ loại trừ bản ghi hiện tại khi cập nhật.
   */
  async existsByKey(
    abbreviationKey: string,
    excludeId?: string,
  ): Promise<boolean> {
    const query: Record<string, unknown> = { abbreviationKey };
    if (excludeId) {
      query._id = { $ne: excludeId };
    }

    const exists = await this.ttsAbbreviationModel.exists(query);
    return Boolean(exists);
  }

  /**
   * Tạo cấu hình viết tắt mới.
   */
  async create(
    payload: Partial<TtsAbbreviation>,
  ): Promise<TtsAbbreviationDocument> {
    return this.ttsAbbreviationModel.create(payload);
  }

  /**
   * Xóa cấu hình theo id và trả về bản ghi đã xóa để controller phản hồi ổn định.
   */
  async deleteById(id: string): Promise<TtsAbbreviationDocument | null> {
    return this.ttsAbbreviationModel.findByIdAndDelete(id).exec();
  }
}
