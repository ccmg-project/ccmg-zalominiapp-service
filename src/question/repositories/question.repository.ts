import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Question, QuestionDocument } from '../schemas/question.schema';
import { ExamCategory } from '../../exams/schemas/exam.schema';

@Injectable()
export class QuestionRepository {
  constructor(
    @InjectModel(Question.name)
    private readonly questionModel: Model<QuestionDocument>,
  ) {}

  async create(
    createQuestionDto: Partial<Question>,
  ): Promise<QuestionDocument> {
    const newQuestion = new this.questionModel(createQuestionDto);
    return newQuestion.save();
  }

  async findAll(): Promise<QuestionDocument[]> {
    return this.questionModel.find().sort({ createdAt: -1 }).exec();
  }

  async findById(id: string): Promise<QuestionDocument | null> {
    return this.questionModel.findById(id).exec();
  }

  async findByCategory(category: ExamCategory): Promise<QuestionDocument[]> {
    return this.questionModel.find({ category }).sort({ createdAt: -1 }).exec();
  }

  // Lấy ngẫu nhiên n câu hỏi theo danh mục (hữu ích để tạo đề tự động)
  async findRandomByCategory(
    category: ExamCategory,
    limit: number,
  ): Promise<QuestionDocument[]> {
    return this.questionModel
      .aggregate([{ $match: { category } }, { $sample: { size: limit } }])
      .exec();
  }

  // Tìm kiếm câu hỏi theo nội dung (full-text search)
  async search(keyword: string): Promise<QuestionDocument[]> {
    return this.questionModel.find({ $text: { $search: keyword } }).exec();
  }

  async update(
    id: string,
    updateQuestionDto: Partial<Question>,
  ): Promise<QuestionDocument | null> {
    return this.questionModel
      .findByIdAndUpdate(id, updateQuestionDto, { new: true })
      .exec();
  }

  async delete(id: string): Promise<QuestionDocument | null> {
    return this.questionModel.findByIdAndDelete(id).exec();
  }
}
