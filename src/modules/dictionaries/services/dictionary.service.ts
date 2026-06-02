import { Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { DictionaryRepository } from '../repositories/dictionary.repository';

@Injectable()
export class DictionaryService {
  constructor(private readonly dictionaryRepository: DictionaryRepository) {}

  async findAll(page: number, limit: number) {
    return this.dictionaryRepository.findAll(page, limit);
  }

  async findOne(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException(
        `Dictionary with ID ${id} not found (Invalid ID)`,
      );
    }
    const dictionary = await this.dictionaryRepository.findById(id);
    if (!dictionary) {
      throw new NotFoundException(`Dictionary with ID ${id} not found`);
    }
    return dictionary;
  }
}
