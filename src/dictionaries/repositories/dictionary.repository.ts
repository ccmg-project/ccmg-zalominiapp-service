import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Dictionary, DictionaryDocument } from '../schemas/dictionary.schema';

@Injectable()
export class DictionaryRepository {
  constructor(
    @InjectModel(Dictionary.name)
    private readonly dictionaryModel: Model<DictionaryDocument>,
  ) {}

  async findAll(): Promise<DictionaryDocument[]> {
    return this.dictionaryModel.find().sort({ createdAt: -1 }).exec();
  }

  async findById(id: string): Promise<DictionaryDocument | null> {
    return this.dictionaryModel.findById(id).exec();
  }
}
