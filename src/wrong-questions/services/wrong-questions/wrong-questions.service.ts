import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { WrongQuestionRepository } from 'src/wrong-questions/repositories/wrong-question.repository';
import { ExamHistory, ExamHistoryDocument } from 'src/exams/schemas/exam-history.schema';
import { WrongQuestion } from '../../schemas/wrong-question.schema';
import { Question } from 'src/question/schemas/question.schema';
import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PaginationQueryDto } from 'src/common/dto/pagination-query.dto';

@Injectable()
export class WrongQuestionsService {
  constructor(
    private readonly repository: WrongQuestionRepository,
    @InjectModel(ExamHistory.name) private examHistoryModel: Model<ExamHistoryDocument>,
  ) {}

  async getMyWrongQuestions(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<{ data: WrongQuestion[]; total: number; page: number; limit: number }> {
    const { page = 1, limit = 20 } = query;
    const result = await this.repository.findPendingByUser(userId, page, limit);

    return {
      ...result,
      page,
      limit,
    };
  }

  async getMyStatistics(userId: string): Promise<{ total: number; pending: number; solved: number }> {
    return this.repository.getStatistics(userId);
  }

  async submitRetry(userId: string, id: string, chosenOption: string): Promise<{ success: boolean; message: string }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID câu hỏi sai không hợp lệ');
    }

    const record = await this.repository.findById(id);
    if (!record || record.userId.toString() !== userId) {
      throw new NotFoundException('Không tìm thấy bản ghi hoặc bạn không có quyền');
    }

    const question = record.questionId as unknown as Question;
    // Tìm trong mảng options của câu hỏi xem key user chọn có isCorrect = true không
    const isCorrect = question?.options?.find((o) => o.key === chosenOption)?.isCorrect === true;

    if (isCorrect) {
      // Nếu đúng, đánh dấu SOLVED.
      await this.repository.markAsSolved(id);
      return {
        success: true,
        message: 'Chúc mừng! Bạn đã trả lời đúng và câu hỏi đã được xóa khỏi danh sách sai.',
      };
    } else {
      await this.repository.incrementAttempts(id);
      return {
        success: false,
        message: 'Rất tiếc, bạn vẫn chọn chưa đúng. Hãy thử lại nhé!',
      };
    }
  }

  // Phương thức dùng nội bộ để cứu câu sai từ ExamService
  async addWrongQuestions(userId: string, questionIds: string[], examId: string): Promise<void> {
    const promises = questionIds.map(qId => 
      this.repository.upsertWrongQuestion(userId, qId, examId)
    );
    await Promise.all(promises);
  }

  // Lấy các câu sai từ dữ liệu lịch sử cũ
  async syncFromExistingHistory(): Promise<{ success: boolean; totalMigrated: number; totalHistoriesProcessed: number }> {
    const histories = await this.examHistoryModel.find().exec();
    let totalMigrated = 0;

    for (const history of histories) {
      const wrongQuestionIds = history.answers
        .filter(a => a.isCorrect === false)
        .map(a => a.questionId.toString());

      if (wrongQuestionIds.length > 0) {
        await this.addWrongQuestions(
          history.userId.toString(),
          wrongQuestionIds,
          history.examId.toString()
        );
        totalMigrated += (new Set(wrongQuestionIds)).size;
      }
    }

    return { 
      success: true, 
      totalMigrated, 
      totalHistoriesProcessed: histories.length 
    };
  }
}
