import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  FlashcardSet,
  FlashcardSetDocument,
} from '../schemas/flashcard-set.schema';

@Injectable()
export class FlashcardSetRepository {
  constructor(
    @InjectModel(FlashcardSet.name)
    private readonly setModel: Model<FlashcardSetDocument>,
  ) {}

  async create(data: Partial<FlashcardSet>): Promise<FlashcardSetDocument> {
    return new this.setModel(data).save();
  }

  async findById(id: string): Promise<FlashcardSetDocument | null> {
    return this.setModel.findById(id).exec();
  }

  async findByCreator(creatorId: string): Promise<FlashcardSetDocument[]> {
    return this.setModel
      .find({ creatorId: new Types.ObjectId(creatorId) })
      .sort({ createdAt: -1 })
      .exec();
  }

  async findByIds(ids: string[]): Promise<FlashcardSetDocument[]> {
    return this.setModel
      .find({ _id: { $in: ids.map((id) => new Types.ObjectId(id)) } })
      .exec();
  }

  async update(
    id: string,
    data: Partial<FlashcardSet>,
  ): Promise<FlashcardSetDocument | null> {
    return this.setModel.findByIdAndUpdate(id, data, { new: true }).exec();
  }

  async delete(id: string): Promise<FlashcardSetDocument | null> {
    return this.setModel.findByIdAndDelete(id).exec();
  }
}
