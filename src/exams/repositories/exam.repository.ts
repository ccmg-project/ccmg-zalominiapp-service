import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Exam, ExamCategory, ExamDocument } from '../schemas/exam.schema';

@Injectable()
export class ExamRepository {
  constructor(
    @InjectModel(Exam.name) private readonly examModel: Model<ExamDocument>,
  ) {}

  async create(createExamDto: Partial<Exam>): Promise<ExamDocument> {
    const newExam = new this.examModel(createExamDto);
    return newExam.save();
  }

  async findAll(): Promise<ExamDocument[]> {
    return this.examModel
      .find()
      .populate('questions.questionId')
      .sort({ createdAt: -1 })
      .exec();
  }

  async findById(id: string): Promise<ExamDocument | null> {
    return this.examModel.findById(id).populate('questions.questionId').exec();
  }

  async findByCategory(category: ExamCategory): Promise<ExamDocument[]> {
    return this.examModel
      .find({ category })
      .populate('questions.questionId')
      .sort({ createdAt: -1 })
      .exec();
  }

  async update(
    id: string,
    updateExamDto: Partial<Exam>,
  ): Promise<ExamDocument | null> {
    return this.examModel
      .findByIdAndUpdate(id, updateExamDto, { new: true })
      .exec();
  }

  async delete(id: string): Promise<ExamDocument | null> {
    return this.examModel.findByIdAndDelete(id).exec();
  }
}
