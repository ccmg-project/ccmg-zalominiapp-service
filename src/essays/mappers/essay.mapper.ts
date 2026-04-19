// src/essay/mappers/essay.mapper.ts

import { EssayResponseDto } from '../dto/response/essay.response.dto';
import { EssayDocument } from '../schemas/essay.schema';

export class EssayMapper {
  static toDto(essay: EssayDocument): EssayResponseDto {
    return {
      id: essay._id.toString(),
      content: essay.content,
      tag: essay.tag,
      category: essay.category,
      keywords: essay.keywords ?? [],
      isVerified: essay.isVerified,
      isLawUpdating: essay.isLawUpdating,
      createdAt: essay.createdAt,
      updatedAt: essay.updatedAt,
    };
  }

  static toDtos(essays: EssayDocument[]): EssayResponseDto[] {
    return essays.map((essay) => this.toDto(essay));
  }
}
