import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { WrongQuestionRepository } from 'src/modules/wrong-questions/repositories/wrong-question.repository';
import {
  ExamHistory,
  ExamHistoryDocument,
  QuestionSnapshot,
} from 'src/modules/exams/schemas/exam-history.schema';
import { WrongQuestion } from 'src/modules/wrong-questions/schemas/wrong-question.schema';
import { Question } from 'src/modules/questions/schemas/question.schema';
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Inject,
} from '@nestjs/common';
import { PaginationQueryDto } from 'src/common/dto/pagination-query.dto';
import { QuestionService } from 'src/modules/questions/services/question.service';

@Injectable()
export class WrongQuestionsService {
  constructor(
    private readonly repository: WrongQuestionRepository,
    @InjectModel(ExamHistory.name)
    private examHistoryModel: Model<ExamHistoryDocument>,
    private readonly questionService: QuestionService,
  ) {}

  async getMyWrongQuestions(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<{
    data: WrongQuestion[];
    total: number;
    page: number;
    limit: number;
  }> {
    const { page = 1, limit = 20 } = query;
    const result = await this.repository.findPendingByUser(userId, page, limit);
    const data = await Promise.all(
      result.data.map((record: any) => this.appendPresignedUrls(record)),
    );

    return {
      ...result,
      data,
      page,
      limit,
    };
  }

  private async appendPresignedUrls(record: any): Promise<WrongQuestion> {
    const data =
      typeof record.toObject === 'function' ? record.toObject() : record;
    const result = { ...data };

    if (result.questionSnapshot) {
      result.questionSnapshot = await this.questionService.appendPresignedUrl(
        result.questionSnapshot,
      );
    }

    if (result.questionId && typeof result.questionId === 'object') {
      result.questionId = await this.questionService.appendPresignedUrl(
        result.questionId,
      );
    }

    return result;
  }

  async getMyStatistics(
    userId: string,
  ): Promise<{ total: number; pending: number; solved: number }> {
    return this.repository.getStatistics(userId);
  }

  async submitRetry(
    userId: string,
    id: string,
    chosenOption: string,
  ): Promise<{ success: boolean; message: string }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID câu hỏi sai không hợp lệ');
    }

    const record = await this.repository.findById(id);
    if (!record || record.userId.toString() !== userId) {
      throw new NotFoundException(
        'Không tìm thấy bản ghi hoặc bạn không có quyền',
      );
    }

    const question =
      record.questionSnapshot || (record.questionId as unknown as Question);
    // Tìm trong mảng options của câu hỏi xem key user chọn có isCorrect = true không
    const normalizedChoice = String(chosenOption || '')
      .trim()
      .toUpperCase();
    let isCorrect = false;

    // const viTranslation = this.getTranslation(question, 'vi');
    if (!isCorrect && Array.isArray((question as any)?.options)) {
      const selectedOption = (question as any).options.find(
        (opt: any) =>
          String(opt.key || '')
            .trim()
            .toUpperCase() === normalizedChoice,
      );
      if (selectedOption) {
        isCorrect = selectedOption.isCorrect === true;
      }
    }

    if (isCorrect) {
      // Nếu đúng, đánh dấu SOLVED.
      await this.repository.markAsSolved(id);
      return {
        success: true,
        message:
          'Chúc mừng! Bạn đã trả lời đúng và câu hỏi đã được xóa khỏi danh sách sai.',
      };
    } else {
      await this.repository.incrementAttempts(id);
      return {
        success: false,
        message: 'Rất tiếc, bạn vẫn chọn chưa đúng. Hãy thử lại nhé!',
      };
    }
  }

  async addWrongQuestions(
    userId: string,
    wrongData: { questionId: string; snapshot: QuestionSnapshot }[],
    examId: string,
  ): Promise<void> {
    const promises = wrongData.map((data) =>
      this.repository.upsertWrongQuestion(
        userId,
        data.questionId,
        examId,
        data.snapshot,
      ),
    );
    await Promise.all(promises);
  }

  async bulkCreateFromIds(
    userId: string,
    questionIds: string[],
    examId?: string,
  ): Promise<void> {
    const promises = questionIds.map(async (qId) => {
      let snapshot: QuestionSnapshot | undefined = undefined;
      try {
        const question = await this.questionService.findOne(qId);
        if (question) {
          const viTranslation = this.getTranslation(question, 'vi');
          const correctAnswerId = String(question.correctAnswerId || '')
            .trim()
            .toUpperCase();
          snapshot = {
            content: viTranslation?.content || '',
            audioKey: viTranslation?.audioKey || '',
            options: this.resolveSnapshotOptions(
              question,
              viTranslation,
              correctAnswerId,
            ),
            explanation: viTranslation?.explanation || '',
          };
        }
      } catch (error) {
        // Bỏ qua lỗi nếu không tìm thấy question (vd Invalid ID)
      }
      return this.repository.upsertWrongQuestion(userId, qId, examId, snapshot);
    });
    await Promise.all(promises);
  }
  async clearMyWrongQuestions(userId: string): Promise<void> {
    await this.repository.deleteAllByUser(userId);
  }

  async softDeleteBulk(userId: string, ids: string[]): Promise<void> {
    const validIds = ids.filter((id) => Types.ObjectId.isValid(id));
    if (validIds.length === 0) {
      throw new BadRequestException('Không có ID câu hỏi sai nào hợp lệ');
    }
    await this.repository.markAsSolvedBulk(userId, validIds);
  }

  async hardDeleteBulk(userId: string, ids: string[]): Promise<void> {
    const validIds = ids.filter((id) => Types.ObjectId.isValid(id));
    if (validIds.length === 0) {
      throw new BadRequestException('Không có ID câu hỏi sai nào hợp lệ');
    }
    await this.repository.deleteByIdsBulk(userId, validIds);
  }

  private getTranslation(question: any, language: string) {
    const translations = question?.translations;
    if (!translations) return null;
    if (translations instanceof Map) return translations.get(language);
    return translations[language] || null;
  }

  private resolveSnapshotOptions(
    question: any,
    translation: any,
    correctAnswerId: string,
  ) {
    if (Array.isArray(question?.options) && question.options.length) {
      return question.options.map((option: any) => ({
        key: option.key,
        text: option.text,
        isCorrect:
          Boolean(correctAnswerId && option.key === correctAnswerId) ||
          Boolean(option.isCorrect),
        audioKey: option.audioKey,
      }));
    }

    return (Array.isArray(translation?.answers) ? translation.answers : []).map(
      (answer: any) => {
        const key = String(answer?.id || answer?.key || '')
          .trim()
          .toUpperCase();
        return {
          key,
          text: answer?.text || '',
          isCorrect: Boolean(correctAnswerId && key === correctAnswerId),
          audioKey: answer?.audioKey,
        };
      },
    );
  }
}
