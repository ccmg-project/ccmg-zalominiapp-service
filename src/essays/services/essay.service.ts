import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { isValidObjectId } from 'mongoose';

import { EssayRepository } from '../repositories/essay.repository';
import { EssayMapper } from '../mappers/essay.mapper';

import { CreateEssayRequestDto } from '../dto/request/create-essay.request.dto';
import { UpdateEssayRequestDto } from '../dto/request/update-essay.request.dto';
import { GetEssaysQueryDto } from '../dto/request/query-essay.request.dto';

import {
  EssayResponseDto,
  EssayCategoriesResponseDto,
} from '../dto/response/essay.response.dto';

@Injectable()
export class EssayService {
  constructor(private readonly essayRepository: EssayRepository) {}

  // ─── Helpers ─────────────────────────────────────────────

  private validateObjectId(id: string): void {
    if (!isValidObjectId(id)) {
      throw new BadRequestException(`ID không hợp lệ: ${id}`);
    }
  }

  // ─── Public Methods ──────────────────────────────────────

  async findAll(query: GetEssaysQueryDto): Promise<EssayResponseDto[]> {
    const { group, search } = query;

    // ưu tiên search text
    if (search?.trim()) {
      const essays = await this.essayRepository.findByText(search.trim());
      return EssayMapper.toDtos(essays);
    }

    const filter = group ? { category: group } : {};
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

  async create(dto: CreateEssayRequestDto): Promise<EssayResponseDto> {
    const essay = await this.essayRepository.create(dto);

    return EssayMapper.toDto(essay);
  }

  async update(
    id: string,
    dto: UpdateEssayRequestDto,
  ): Promise<EssayResponseDto> {
    this.validateObjectId(id);

    const essay = await this.essayRepository.update(id, dto);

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
}
