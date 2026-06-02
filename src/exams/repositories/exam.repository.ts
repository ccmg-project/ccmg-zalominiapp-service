import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Exam, ExamCategory, ExamDocument } from '../schemas/exam.schema';
import { from } from 'rxjs';

@Injectable()
export class ExamRepository {
  constructor(
    @InjectModel(Exam.name) private readonly examModel: Model<ExamDocument>,
  ) {}

  async create(createExamDto: Partial<Exam>): Promise<ExamDocument> {
    const newExam = new this.examModel(createExamDto);
    return newExam.save();
  }

  async findAll(category?: ExamCategory, status?: string): Promise<ExamDocument[]> {
    const filter: any = {};
    if (category) filter.category = category;
    if (status) filter.status = status;

    return this.examModel
      .find(filter)
      .sort({ createdAt: 1 })
      .exec();
  }

  async findById(id: string): Promise<ExamDocument | null> {
    return this.examModel.findById(id).populate('questions.questionId').exec();
  }

  async findByCategory(category: ExamCategory, status?: string): Promise<ExamDocument[]> {
    const filter: any = { category };
    if (status) filter.status = status;
    
    return this.examModel
      .find(filter)
      .sort({ createdAt: 1 })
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

  async findHistoryDetailWithQuestions(historyId: string, userId?: string) {
    const hId = new Types.ObjectId(historyId);

    const query: any = { _id: hId };
    if (userId) {
      query.userId = new Types.ObjectId(userId);
    }

    const history = await this.examModel.db
      .collection('examhistories')
      .findOne(query);

    if (!history) return [];

    // Chuyển đổi dữ liệu từ snapshot để khớp với format cũ cho Frontend
    const details = history.answers.map((answer: any) => ({
      questionId: answer.questionId,
      content: answer.questionSnapshot?.content || 'Câu hỏi đã bị xoá',
      audioKey: answer.questionSnapshot?.audioKey,
      options: answer.questionSnapshot?.options || [],
      explanation: answer.questionSnapshot?.explanation || null,
      chosenOption: answer.chosenOption,
      isCorrect: answer.isCorrect,
      isSkipped: !answer.chosenOption,
      displayOrder: answer.displayOrder,
      questionStatus: answer.questionStatus || 'active',
    }));

    return [
      {
        _id: history._id,
        userId: history.userId,
        examId: history.examId,
        score: history.score,
        totalQuestions: history.totalQuestions,
        correctQuestions: history.correctQuestions,
        isPassed: history.isPassed,
        questionOrder: history.questionOrder,
        details: details,
        startedAt: history.startedAt,
        submittedAt: history.submittedAt,
        timeTakenSeconds: history.timeTakenSeconds,
        examStatus: history.examStatus || 'active',
      },
    ];
  }
}
