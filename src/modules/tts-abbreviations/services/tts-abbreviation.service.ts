import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import {
  escapeRegex,
  normalizeQuestionContent,
  sanitizeId,
} from '../../../common/utils/text-sanitizer.util';
import { CreateTtsAbbreviationRequestDto } from '../dto/create-tts-abbreviation.request.dto';
import { UpdateTtsAbbreviationRequestDto } from '../dto/update-tts-abbreviation.request.dto';
import {
  TtsAbbreviation,
  TtsAbbreviationDocument,
} from '../schemas/tts-abbreviation.schema';
import { TtsAbbreviationRepository } from '../repositories/tts-abbreviation.repository';

export type TtsReplacementTargetType = 'question' | 'option';

export interface TtsReplacementResult {
  expandedText: string;
  appliedAbbreviations: Array<{
    id: string;
    abbreviation: string;
    expansion: string;
    priority: number;
    matchCount: number;
  }>;
}

const DEFAULT_CACHE_TTL_MS = 60 * 1000;
const WORD_CHAR_CLASS = '\\p{L}\\p{N}_';
const MIN_REPLACEABLE_ABBREVIATION_LENGTH = 2;
const ANSWER_LABEL_ABBREVIATION_REGEX = /^[A-D]$/i;
const MULTIPLY_OPERATOR_ABBREVIATION_REGEX = /^[xX\u00D7]$/u;

@Injectable()
export class TtsAbbreviationService {
  private activeCacheExpiresAt = 0;
  private activeCacheItems: TtsAbbreviationResponse[] = [];

  constructor(
    private readonly ttsAbbreviationRepository: TtsAbbreviationRepository,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Lấy danh sách cấu hình viết tắt cho màn quản trị.
   */
  async findAll(includeInactive = true): Promise<TtsAbbreviationResponse[]> {
    const docs = await this.ttsAbbreviationRepository.findAll(includeInactive);
    return docs.map((doc) => this.mapToResponse(doc));
  }

  /**
   * Lấy chi tiết một cấu hình viết tắt theo id.
   */
  async findOne(id: string): Promise<TtsAbbreviationResponse> {
    const doc = await this.getExistingDocument(id);
    return this.mapToResponse(doc);
  }

  /**
   * Tạo cấu hình viết tắt, dùng key chuẩn hóa để chống trùng hoa/thường và khoảng trắng.
   */
  async create(
    dto: CreateTtsAbbreviationRequestDto,
  ): Promise<TtsAbbreviationResponse> {
    const payload = this.normalizePayload(dto);
    await this.ensureUniqueAbbreviationKey(payload.abbreviationKey);

    const created = await this.ttsAbbreviationRepository.create(payload);
    this.invalidateActiveCache();
    return this.mapToResponse(created);
  }

  /**
   * Cập nhật cấu hình hiện có, chỉ thay đổi các trường được gửi lên.
   */
  async update(
    id: string,
    dto: UpdateTtsAbbreviationRequestDto,
  ): Promise<TtsAbbreviationResponse> {
    const existing = await this.getExistingDocument(id);
    const payload = this.normalizePayload({
      abbreviation: dto.abbreviation ?? existing.abbreviation,
      expansion: dto.expansion ?? existing.expansion,
      isActive: dto.isActive ?? existing.isActive,
      priority: dto.priority ?? existing.priority,
    });

    await this.ensureUniqueAbbreviationKey(payload.abbreviationKey, id);

    existing.abbreviation = payload.abbreviation;
    existing.abbreviationKey = payload.abbreviationKey;
    existing.expansion = payload.expansion;
    existing.isActive = payload.isActive;
    existing.priority = payload.priority;

    await existing.save();
    this.invalidateActiveCache();
    return this.mapToResponse(existing);
  }

  /**
   * Xóa cấu hình viết tắt và làm mới cache thay thế TTS.
   */
  async remove(id: string): Promise<{ id: string }> {
    this.ensureValidObjectId(id);
    const deleted = await this.ttsAbbreviationRepository.deleteById(id);
    if (!deleted) {
      throw new NotFoundException('Không tìm thấy từ viết tắt TTS.');
    }

    this.invalidateActiveCache();
    return { id: sanitizeId(deleted._id) };
  }

  /**
   * Thay thế từ viết tắt trong text trước khi gửi sang provider tạo giọng đọc.
   */
  async replaceAbbreviationsInText(
    text: string,
    options: { targetType?: TtsReplacementTargetType } = {},
  ): Promise<TtsReplacementResult> {
    const sourceText = normalizeQuestionContent(text);
    const targetType = options.targetType === 'option' ? 'option' : 'question';
    if (!sourceText) {
      return { expandedText: '', appliedAbbreviations: [] };
    }

    const activeItems = await this.readActiveAbbreviations();
    if (activeItems.length === 0) {
      return { expandedText: sourceText, appliedAbbreviations: [] };
    }

    let expandedText = sourceText;
    const appliedMap = new Map<
      string,
      TtsReplacementResult['appliedAbbreviations'][number]
    >();

    for (const item of activeItems) {
      if (
        this.shouldSkipAbbreviationForTarget(
          item.abbreviation,
          targetType,
          item.expansion,
        )
      ) {
        continue;
      }

      const regex = this.buildReplacementRegex(item.abbreviation);
      const matched = expandedText.match(regex);
      if (!matched?.length) continue;

      expandedText = expandedText.replace(regex, item.expansion);
      appliedMap.set(item.abbreviationKey, {
        id: item.id,
        abbreviation: item.abbreviation,
        expansion: item.expansion,
        priority: item.priority,
        matchCount: matched.length,
      });
    }

    return {
      expandedText,
      appliedAbbreviations: Array.from(appliedMap.values()),
    };
  }

  /**
   * Xóa cache khi dữ liệu viết tắt thay đổi để lần đọc sau luôn lấy cấu hình mới.
   */
  invalidateActiveCache(): void {
    this.activeCacheExpiresAt = 0;
    this.activeCacheItems = [];
  }

  /**
   * Đọc cache cấu hình active, giảm truy vấn DB khi tạo nhiều audio liên tiếp.
   */
  private async readActiveAbbreviations(): Promise<TtsAbbreviationResponse[]> {
    if (
      Date.now() < this.activeCacheExpiresAt &&
      this.activeCacheItems.length > 0
    ) {
      return this.activeCacheItems;
    }

    const docs = await this.ttsAbbreviationRepository.findActive();
    this.activeCacheItems = this.sortReplacementItems(
      docs.map((doc) => this.mapToResponse(doc)),
    );
    this.activeCacheExpiresAt = Date.now() + this.getCacheTtlMs();
    return this.activeCacheItems;
  }

  /**
   * Lấy TTL cache từ config để có thể giảm/tăng tần suất đọc DB theo môi trường.
   */
  private getCacheTtlMs(): number {
    const ttlMs = this.configService.get<number>(
      'dictionary.ttsAbbreviationCacheTtlMs',
    );
    return Number.isFinite(ttlMs) && Number(ttlMs) > 0
      ? Number(ttlMs)
      : DEFAULT_CACHE_TTL_MS;
  }

  /**
   * Chuẩn hóa payload trước khi lưu để validate nhất quán giữa create và update.
   */
  private normalizePayload(input: {
    abbreviation?: string;
    expansion?: string;
    isActive?: boolean;
    priority?: number;
  }): TtsAbbreviation {
    const abbreviation = normalizeQuestionContent(input.abbreviation);
    const expansion = normalizeQuestionContent(input.expansion);
    if (!abbreviation) {
      throw new BadRequestException('Từ viết tắt không được để trống.');
    }
    if (!expansion) {
      throw new BadRequestException('Nội dung mở rộng không được để trống.');
    }

    return {
      abbreviation,
      abbreviationKey: abbreviation.toLowerCase(),
      expansion,
      isActive: input.isActive === undefined ? true : Boolean(input.isActive),
      priority: Number.isInteger(Number(input.priority))
        ? Number(input.priority)
        : 0,
    };
  }

  /**
   * Đảm bảo không có hai cấu hình trỏ tới cùng một từ viết tắt đã chuẩn hóa.
   */
  private async ensureUniqueAbbreviationKey(
    abbreviationKey: string,
    excludeId?: string,
  ): Promise<void> {
    const exists = await this.ttsAbbreviationRepository.existsByKey(
      abbreviationKey,
      excludeId,
    );
    if (exists) {
      throw new ConflictException(
        'Từ viết tắt đã tồn tại trong danh sách TTS.',
      );
    }
  }

  /**
   * Lấy document hiện có và chuẩn hóa lỗi id không hợp lệ.
   */
  private async getExistingDocument(
    id: string,
  ): Promise<TtsAbbreviationDocument> {
    this.ensureValidObjectId(id);
    const doc = await this.ttsAbbreviationRepository.findById(id);
    if (!doc) {
      throw new NotFoundException('Không tìm thấy từ viết tắt TTS.');
    }
    return doc;
  }

  /**
   * Kiểm tra ObjectId để tránh query DB với id sai định dạng.
   */
  private ensureValidObjectId(id: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID từ viết tắt không hợp lệ.');
    }
  }

  /**
   * Sắp xếp thứ tự thay thế: ưu tiên cao trước, cụm dài trước để tránh đè cụm con.
   */
  private sortReplacementItems(
    items: TtsAbbreviationResponse[],
  ): TtsAbbreviationResponse[] {
    return [...items].sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      if (b.abbreviation.length !== a.abbreviation.length) {
        return b.abbreviation.length - a.abbreviation.length;
      }
      return a.abbreviation.localeCompare(b.abbreviation, 'vi');
    });
  }

  /**
   * Tạo regex có boundary Unicode để không thay nhầm bên trong một từ dài hơn.
   */
  private buildReplacementRegex(abbreviation: string): RegExp {
    const escaped = escapeRegex(abbreviation);
    return new RegExp(
      `(?<![${WORD_CHAR_CLASS}])${escaped}(?![${WORD_CHAR_CLASS}])`,
      'giu',
    );
  }

  /**
   * Chặn các viết tắt dễ gây thay thế nhầm trong câu hỏi hoặc đáp án.
   */
  private shouldSkipAbbreviationForTarget(
    abbreviation: string,
    targetType: TtsReplacementTargetType,
    expansion: string,
  ): boolean {
    const allowedSingleCharMath = this.isAllowedSingleCharMathAbbreviation(
      abbreviation,
      expansion,
    );
    const allowedSymbolicOperator =
      this.isAllowedSymbolicOperatorAbbreviation(abbreviation);
    const allowedAlphaNumericUnit =
      this.isAlphaNumericUnitAbbreviation(abbreviation);

    if (
      this.isUnsafeShortAbbreviation(abbreviation) &&
      !allowedSingleCharMath &&
      !allowedSymbolicOperator
    ) {
      return true;
    }
    if (
      this.isNumericOnlyAbbreviation(abbreviation) ||
      this.isNumericSlashAbbreviation(abbreviation)
    ) {
      return true;
    }
    if (
      targetType === 'option' &&
      ANSWER_LABEL_ABBREVIATION_REGEX.test(abbreviation.trim())
    ) {
      return true;
    }
    if (
      targetType === 'option' &&
      !this.isStrictOptionAbbreviation(abbreviation) &&
      !allowedSingleCharMath &&
      !allowedSymbolicOperator &&
      !allowedAlphaNumericUnit
    ) {
      return true;
    }

    return false;
  }

  /**
   * Nhận diện viết tắt đáp án dạng in hoa để hạn chế thay nhầm văn bản thường.
   */
  private isStrictOptionAbbreviation(abbreviation: string): boolean {
    const compact = abbreviation.trim();
    return Boolean(
      compact &&
      !/\s/.test(compact) &&
      /\p{Lu}/u.test(compact) &&
      !/\p{Ll}/u.test(compact),
    );
  }

  /**
   * Cho phép đơn vị ngắn có chữ và số như m2, km2 trong đáp án.
   */
  private isAlphaNumericUnitAbbreviation(abbreviation: string): boolean {
    const compact = normalizeQuestionContent(abbreviation).replace(/\s+/g, '');
    return Boolean(
      compact &&
      compact.length <= 12 &&
      /\p{L}/u.test(compact) &&
      /\d/u.test(compact) &&
      /^[\p{L}\d]+$/u.test(compact),
    );
  }

  /**
   * Chặn viết tắt quá ngắn nếu không nằm trong nhóm toán tử an toàn.
   */
  private isUnsafeShortAbbreviation(abbreviation: string): boolean {
    const compact = normalizeQuestionContent(abbreviation).replace(/\s+/g, '');
    return compact.length < MIN_REPLACEABLE_ABBREVIATION_LENGTH;
  }

  /**
   * Cho phép ký tự nhân x/× đọc thành "nhân" theo cấu hình.
   */
  private isAllowedSingleCharMathAbbreviation(
    abbreviation: string,
    expansion: string,
  ): boolean {
    const compact = normalizeQuestionContent(abbreviation).replace(/\s+/g, '');
    if (!compact || compact.length !== 1) return false;
    return (
      MULTIPLY_OPERATOR_ABBREVIATION_REGEX.test(compact) &&
      normalizeQuestionContent(expansion).toLowerCase() === 'nhân'
    );
  }

  /**
   * Cho phép toán tử ký hiệu phổ biến được đọc theo cấu hình riêng.
   */
  private isAllowedSymbolicOperatorAbbreviation(abbreviation: string): boolean {
    const compact = normalizeQuestionContent(abbreviation).replace(/\s+/g, '');
    return /^(?:<|>|=|<=|>=|!=|<>|->|=>|<-)$/u.test(compact);
  }

  /**
   * Chặn cụm chỉ gồm số để không phá ngày tháng, năm hoặc tỉ lệ.
   */
  private isNumericOnlyAbbreviation(abbreviation: string): boolean {
    return /^\d[\d.,]*$/.test(
      normalizeQuestionContent(abbreviation).replace(/\s+/g, ''),
    );
  }

  /**
   * Chặn cụm số có dấu gạch chéo như ngày tháng hoặc số văn bản.
   */
  private isNumericSlashAbbreviation(abbreviation: string): boolean {
    return /^(\d+\s*\/\s*)+\d+$/.test(normalizeQuestionContent(abbreviation));
  }

  /**
   * Chuẩn hóa document MongoDB thành response không phụ thuộc virtual id.
   */
  private mapToResponse(doc: TtsAbbreviationDocument): TtsAbbreviationResponse {
    return {
      id: sanitizeId(doc._id),
      abbreviation: doc.abbreviation,
      abbreviationKey: doc.abbreviationKey,
      expansion: doc.expansion,
      isActive: Boolean(doc.isActive),
      priority: Number(doc.priority || 0),
      createdAt: doc.createdAt ?? null,
      updatedAt: doc.updatedAt ?? null,
    };
  }
}

export interface TtsAbbreviationResponse {
  id: string;
  abbreviation: string;
  abbreviationKey: string;
  expansion: string;
  isActive: boolean;
  priority: number;
  createdAt: Date | null;
  updatedAt: Date | null;
}
