import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { isValidObjectId } from 'mongoose';

import { CurrentUserEditorInfo } from '../../../common/utils/current-user-editor.util';
import { EssayRepository } from '../repositories/essay.repository';
import { EssayMapper } from '../mappers/essay.mapper';

import { CreateEssayRequestDto } from '../dto/request/create-essay.request.dto';
import { UpdateEssayRequestDto } from '../dto/request/update-essay.request.dto';
import { GetEssaysQueryDto } from '../dto/request/query-essay.request.dto';

import {
  EssayResponseDto,
  EssayCategoriesResponseDto,
} from '../dto/response/essay.response.dto';
import { EssayPayloadNormalizerService } from './essay-payload-normalizer.service';

@Injectable()
export class EssayService {
  constructor(
    private readonly essayRepository: EssayRepository,
    private readonly essayNormalizer: EssayPayloadNormalizerService,
  ) {}

  private validateObjectId(id: string): void {
    if (!isValidObjectId(id)) {
      throw new BadRequestException(`ID không hợp lệ: ${id}`);
    }
  }

  async findAll(query: GetEssaysQueryDto): Promise<EssayResponseDto[]> {
    const { category, search } = query;

    // Ưu tiên search text để người dùng tìm nhanh trên toàn bộ ngân hàng tự luận.
    if (search?.trim()) {
      const essays = await this.essayRepository.findByText(search.trim());
      return EssayMapper.toDtos(essays);
    }

    // Category dùng đúng enum hiện tại, không đọc alias hoặc trường trung gian.
    const filter = category ? { category } : {};
    const essays = await this.essayRepository.findAll(filter);

    return EssayMapper.toDtos(essays);
  }

  async findCategories(): Promise<EssayCategoriesResponseDto> {
    const categories = await this.essayRepository.findDistinctCategories();

    return {
      categories: categories as any,
    };
  }

  async findOne(id: string): Promise<EssayResponseDto> {
    this.validateObjectId(id);

    const essay = await this.essayRepository.findById(id);

    if (!essay) {
      throw new NotFoundException(`Không tìm thấy bài luận với ID: ${id}`);
    }

    return EssayMapper.toDto(essay);
  }

  async create(
    dto: CreateEssayRequestDto,
    editorInfo?: CurrentUserEditorInfo | null,
  ): Promise<EssayResponseDto> {
    const payload = this.essayNormalizer.normalizeCreate(dto, editorInfo);
    await this.ensureContentIsUnique(payload.content);
    const essay = await this.essayRepository.create(payload);

    return EssayMapper.toDto(essay);
  }

  async update(
    id: string,
    dto: UpdateEssayRequestDto,
    editorInfo?: CurrentUserEditorInfo | null,
  ): Promise<EssayResponseDto> {
    this.validateObjectId(id);

    const currentEssay = await this.essayRepository.findById(id);
    if (!currentEssay) {
      throw new NotFoundException(`Không tìm thấy bài luận với ID: ${id}`);
    }

    const payload = this.essayNormalizer.normalizeUpdate(
      dto,
      currentEssay,
      editorInfo,
    );
    if (dto.content !== undefined) {
      await this.ensureContentIsUnique(payload.content, id);
    }

    const essay = await this.essayRepository.update(id, payload);

    if (!essay) {
      throw new NotFoundException(`Không tìm thấy bài luận với ID: ${id}`);
    }

    return EssayMapper.toDto(essay);
  }

  async remove(id: string): Promise<{ message: string }> {
    this.validateObjectId(id);

    const essay = await this.essayRepository.softDelete(id);

    if (!essay) {
      throw new NotFoundException(`Không tìm thấy bài luận với ID: ${id}`);
    }

    return {
      message: 'Xóa bài luận thành công',
    };
  }

  /**
   * Kiểm tra trùng nội dung sau khi bỏ marker chú thích để tránh tạo hai câu tự luận giống nhau.
   */
  private async ensureContentIsUnique(
    content: unknown,
    excludeId?: string,
  ): Promise<void> {
    const incomingKey = this.essayNormalizer.buildDuplicateKey(content);
    if (!incomingKey) return;

    const candidates =
      await this.essayRepository.findDuplicateCandidates(excludeId);
    const duplicate = candidates.find(
      (candidate) =>
        this.essayNormalizer.buildDuplicateKey(candidate.content) ===
        incomingKey,
    );

    if (duplicate) {
      throw new ConflictException('Câu hỏi tự luận này đã tồn tại.');
    }
  }
}
