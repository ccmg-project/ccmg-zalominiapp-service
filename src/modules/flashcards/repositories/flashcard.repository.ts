import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Flashcard, FlashcardDocument } from '../schemas/flashcard.schema';

@Injectable()
export class FlashcardRepository {
  constructor(
    @InjectModel(Flashcard.name)
    private readonly flashcardModel: Model<FlashcardDocument>,
  ) {}

  async create(data: Partial<Flashcard>): Promise<FlashcardDocument> {
    const flashcard = new this.flashcardModel(data);
    return flashcard.save();
  }

  async findBySetId(setId: string): Promise<FlashcardDocument[]> {
    return this.flashcardModel
      .find({ setId: new Types.ObjectId(setId) })
      .sort({ question: 1 })
      .exec();
  }

  async findById(id: string): Promise<FlashcardDocument | null> {
    return this.flashcardModel.findById(id).exec();
  }

  async update(
    id: string,
    data: Partial<Flashcard>,
  ): Promise<FlashcardDocument | null> {
    return this.flashcardModel
      .findByIdAndUpdate(id, data, { new: true })
      .exec();
  }

  async delete(id: string): Promise<FlashcardDocument | null> {
    return this.flashcardModel.findByIdAndDelete(id).exec();
  }

  async deleteBySetId(setId: string): Promise<void> {
    await this.flashcardModel
      .deleteMany({ setId: new Types.ObjectId(setId) })
      .exec();
  }
}
