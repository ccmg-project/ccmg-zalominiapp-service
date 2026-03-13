import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Essay, EssayDocument } from '../schemas/essay.schema';
import { ExamCategory } from '../../exams/schemas/exam.schema';

@Injectable()
export class EssayRepository {
  constructor(
    @InjectModel(Essay.name) private essayModel: Model<EssayDocument>,
  ) {}

  async findAll(): Promise<EssayDocument[]> {
    return this.essayModel.find().sort({ createdAt: -1 }).exec();
  }

  async findByCategory(category: ExamCategory): Promise<EssayDocument[]> {
    return this.essayModel
      .find({ category })
      .sort({ createdAt: -1 })
      .exec();
  }

  async findById(id: string): Promise<EssayDocument | null> {
    return this.essayModel.findById(id).exec();
  }

  async create(data: Partial<Essay>): Promise<EssayDocument> {
    const newItem = new this.essayModel(data);
    return newItem.save();
  }

  async update(id: string, data: Partial<Essay>): Promise<EssayDocument | null> {
    return this.essayModel
      .findByIdAndUpdate(id, { $set: data }, { new: true })
      .exec();
  }

  async delete(id: string): Promise<any> {
    return this.essayModel.findByIdAndDelete(id).exec();
  }
}
