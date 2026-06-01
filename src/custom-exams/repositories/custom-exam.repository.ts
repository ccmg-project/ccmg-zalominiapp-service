import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CustomExam, CustomExamDocument } from '../schemas/custom-exam.schema';

@Injectable()
export class CustomExamRepository {
  constructor(
    @InjectModel(CustomExam.name)
    private readonly customExamModel: Model<CustomExamDocument>,
  ) {}

  async create(exam: Partial<CustomExam>): Promise<CustomExamDocument> {
    return new this.customExamModel(exam).save();
  }

  async findMine(userId: string): Promise<CustomExamDocument[]> {
    return this.customExamModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .exec();
  }

  async findMineById(
    userId: string,
    examId: string,
  ): Promise<CustomExamDocument | null> {
    return this.customExamModel
      .findOne({
        _id: new Types.ObjectId(examId),
        userId: new Types.ObjectId(userId),
      })
      .populate('questions.questionId')
      .exec();
  }

  async updateMine(
    userId: string,
    examId: string,
    update: Partial<CustomExam>,
  ): Promise<CustomExamDocument | null> {
    return this.customExamModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(examId),
          userId: new Types.ObjectId(userId),
        },
        update,
        { new: true },
      )
      .exec();
  }

  async deleteMine(
    userId: string,
    examId: string,
  ): Promise<CustomExamDocument | null> {
    return this.customExamModel
      .findOneAndDelete({
        _id: new Types.ObjectId(examId),
        userId: new Types.ObjectId(userId),
      })
      .exec();
  }
}
