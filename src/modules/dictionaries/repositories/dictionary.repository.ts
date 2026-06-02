import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Dictionary, DictionaryDocument } from '../schemas/dictionary.schema';

export interface PaginatedDictionaries {
  data: DictionaryDocument[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

@Injectable()
export class DictionaryRepository {
  constructor(
    @InjectModel(Dictionary.name)
    private readonly dictionaryModel: Model<DictionaryDocument>,
  ) {}

  async findAll(page: number, limit: number): Promise<PaginatedDictionaries> {
    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.dictionaryModel
        .find()
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.dictionaryModel.countDocuments(),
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

  async findById(id: string): Promise<DictionaryDocument | null> {
    return this.dictionaryModel.findById(id).exec();
  }
}
