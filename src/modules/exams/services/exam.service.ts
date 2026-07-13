import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { randomUUID } from 'crypto';
import { OutboxWriter } from 'src/common/events';
import { QuestionService } from 'src/modules/questions/public-api';
import { WrongQuestionsService } from 'src/modules/wrong-questions/public-api';
import { CreateExamDto } from '../dto/create-exam.dto';
import { ExamStatisticsResponseDto } from '../dto/exam-statistics-response.dto';
import { ExamHistoryResponseDto } from '../dto/get-exam-history.dto';
import { SubmitExamDto } from '../dto/submit-exam.dto';
import { UpdateExamDto } from '../dto/update-exam.dto';
import { ExamRepository } from '../repositories/exam.repository';
import { Exam } from '../schemas/exam.schema';
import { ExamCategory, ExamStatus } from 'src/modules/exams/public-api';
import {
  ExamHistory,
  ExamHistoryDocument,
  ExamHistoryType,
} from '../schemas/exam-history.schema';
import { QuestionSnapshot } from 'src/common/schemas/question-snapshot.schema';
import {
  EXAM_COMPLETED_EVENT,
  ExamCompletedEvent,
} from '../events/exam-completed.event';
import { ExamScoringService } from './exam-scoring.service';

interface PopulatedExam {
  _id: Types.ObjectId;
  name: string;
}

@Injectable()
export class ExamService {
  constructor(
    private readonly examRepository: ExamRepository,
    @InjectModel(ExamHistory.name)
    private readonly examHistoryModel: Model<ExamHistoryDocument>,
    private readonly wrongQuestionsService: WrongQuestionsService,
    private readonly questionService: QuestionService,
    private readonly examScoringService: ExamScoringService,
    private readonly outboxWriter: OutboxWriter,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async createExam(createExamDto: CreateExamDto): Promise<Exam> {
    const examData = {
      ...createExamDto,
      questions: createExamDto.questions.map((question) => ({
        order: question.order,
        questionId: new Types.ObjectId(question.questionId),
      })),
    };

    return this.examRepository.create(examData);
  }

  async getAllExams(category?: ExamCategory, status?: string): Promise<Exam[]> {
    return this.examRepository.findAll(category, status);
  }

  async getExamsByCategory(
    category: ExamCategory,
    status?: string,
  ): Promise<Exam[]> {
    return this.examRepository.findByCategory(category, status);
  }

  async getExamById(id: string): Promise<Exam> {
    this.assertValidObjectId(id, 'ID đề thi không hợp lệ.');

    const exam = await this.examRepository.findById(id);
    if (!exam) {
      throw new NotFoundException(`Không tìm thấy đề thi với ID ${id}.`);
    }

    return exam;
  }

  async updateExam(id: string, updateExamDto: UpdateExamDto): Promise<Exam> {
    this.assertValidObjectId(id, 'ID đề thi không hợp lệ.');

    const updateData: Record<string, unknown> = { ...updateExamDto };
    if (updateExamDto.questions) {
      updateData.questions = updateExamDto.questions.map((question) => ({
        order: question.order,
        questionId: new Types.ObjectId(question.questionId),
      }));
    }

    const updated = await this.examRepository.update(id, updateData);
    if (!updated) {
      throw new NotFoundException(`Không tìm thấy đề thi với ID ${id}.`);
    }

    return updated;
  }

  async deleteExam(id: string): Promise<{ id: string }> {
    this.assertValidObjectId(id, 'ID đề thi không hợp lệ.');

    const deleted = await this.examRepository.delete(id);
    if (!deleted) {
      throw new NotFoundException(`Không tìm thấy đề thi với ID ${id}.`);
    }

    return { id };
  }

  async submitExam(
    userId: string,
    targetExamId: string,
    submitExamDto: SubmitExamDto,
    lang?: string,
  ) {
    this.assertValidObjectId(userId, 'ID người dùng không hợp lệ.');
    this.assertValidObjectId(targetExamId, 'ID đề thi không hợp lệ.');

    const exam = await this.examRepository.findById(targetExamId);
    if (!exam) {
      throw new NotFoundException('Không tìm thấy đề thi.');
    }
    if (exam.status !== ExamStatus.ACTIVE) {
      throw new BadRequestException(
        'Đề thi chưa được kích hoạt hoặc đã hết hạn.',
      );
    }

    // Điểm số luôn được tính lại ở server, không tin correctCount/totalQuestions từ client.
    const scoringResult = await this.examScoringService.scoreSubmission(
      exam,
      submitExamDto,
      lang,
    );

    const history = new this.examHistoryModel({
      userId: new Types.ObjectId(userId),
      examId: new Types.ObjectId(targetExamId),
      type: ExamHistoryType.STANDARD,
      score: scoringResult.score,
      totalQuestions: scoringResult.totalQuestions,
      correctQuestions: scoringResult.correctCount,
      isPassed: scoringResult.isPassed,
      timeTakenSeconds: submitExamDto.timeTakenSeconds,
      answers: scoringResult.evaluatedAnswers,
      startedAt: submitExamDto.startedAt
        ? new Date(submitExamDto.startedAt)
        : new Date(),
      submittedAt: new Date(),
      questionOrder: scoringResult.targetQuestionIds,
      examStatus: exam.status,
    });
    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await history.save({ session });

        // Publish the ranking-affecting fact through the outbox instead of calling RankingService directly.
        await this.outboxWriter.append(
          {
            eventId: randomUUID(),
            type: EXAM_COMPLETED_EVENT,
            occurredAt: history.submittedAt,
            aggregateType: 'ExamAttempt',
            aggregateId: history._id.toString(),
            version: 1,
            payload: {
              userId,
              examId: targetExamId,
              historyId: history._id.toString(),
              examType: ExamHistoryType.STANDARD,
              score: scoringResult.score,
              correctQuestions: scoringResult.correctCount,
              totalQuestions: scoringResult.totalQuestions,
              isPassed: scoringResult.isPassed,
            },
          } satisfies ExamCompletedEvent,
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    await this.saveWrongQuestions(
      userId,
      targetExamId,
      scoringResult.evaluatedAnswers,
      scoringResult.targetQuestionIdSet,
    );

    return {
      examId: targetExamId,
      examName: exam.name,
      historyId: history._id.toString(),
      score: scoringResult.score,
      isPassed: scoringResult.isPassed,
      correctCount: scoringResult.correctCount,
      totalQuestions: scoringResult.totalQuestions,
      timeTakenSeconds: submitExamDto.timeTakenSeconds,
    };
  }

  async getMyHistory(userId: string): Promise<ExamHistoryResponseDto[]> {
    this.assertValidObjectId(userId, 'ID người dùng không hợp lệ.');

    const histories = await this.examHistoryModel
      .find({ userId: new Types.ObjectId(userId) })
      .populate('examId', 'name')
      .sort({ submittedAt: -1 })
      .exec();

    return histories.map((history) => this.mapHistoryResponse(history));
  }

  async getMyHistoryByExam(
    userId: string,
    examId: string,
  ): Promise<ExamHistoryResponseDto[]> {
    this.assertValidObjectId(userId, 'ID người dùng không hợp lệ.');
    this.assertValidObjectId(examId, 'ID đề thi không hợp lệ.');

    const histories = await this.examHistoryModel
      .find({
        userId: new Types.ObjectId(userId),
        examId: new Types.ObjectId(examId),
      })
      .populate('examId', 'name')
      .sort({ submittedAt: -1 })
      .exec();

    return histories.map((history) => this.mapHistoryResponse(history));
  }

  async getExamStatistics(userId: string): Promise<ExamStatisticsResponseDto> {
    this.assertValidObjectId(userId, 'ID người dùng không hợp lệ.');

    const stats = await this.examHistoryModel.aggregate([
      { $match: { userId: new Types.ObjectId(userId) } },
      {
        $group: {
          _id: null,
          totalExams: { $sum: 1 },
          avgScore: { $avg: '$score' },
          passedExams: {
            $sum: { $cond: [{ $eq: ['$isPassed', true] }, 1, 0] },
          },
        },
      },
    ]);

    if (stats.length === 0) {
      return { totalExams: 0, averageScore: 0, passRate: 0 };
    }

    const result = stats[0];
    return {
      totalExams: result.totalExams,
      averageScore: Math.round(result.avgScore * 10) / 10,
      passRate: Math.round((result.passedExams / result.totalExams) * 100),
    };
  }

  async getHistoryDetail(historyId: string, userId: string) {
    this.assertValidObjectId(historyId, 'ID lịch sử bài làm không hợp lệ.');
    this.assertValidObjectId(userId, 'ID người dùng không hợp lệ.');

    const historyDetail = await this.loadHistoryDetail(historyId);
    if (historyDetail.userId?.toString() !== userId) {
      throw new ForbiddenException(
        'Bạn không có quyền xem chi tiết bài làm này.',
      );
    }

    delete historyDetail.userId;
    historyDetail.details = await this.questionService.appendPresignedUrls(
      historyDetail.details,
    );

    return historyDetail;
  }

  async getHistoryDetailForAdmin(historyId: string) {
    this.assertValidObjectId(historyId, 'ID lịch sử bài làm không hợp lệ.');

    const historyDetail = await this.loadHistoryDetail(historyId);
    historyDetail.details = await this.questionService.appendPresignedUrls(
      historyDetail.details,
    );

    return historyDetail;
  }

  /**
   * Lưu danh sách câu sai để người dùng có thể ôn lại, chỉ lưu câu đã chọn đáp án.
   */
  private async saveWrongQuestions(
    userId: string,
    examId: string,
    evaluatedAnswers: Array<{
      questionId: Types.ObjectId;
      chosenOption: string;
      isCorrect: boolean;
      questionSnapshot: QuestionSnapshot;
    }>,
    targetQuestionIdSet: Set<string>,
  ): Promise<void> {
    const wrongData = evaluatedAnswers
      .filter(
        (answer) =>
          !answer.isCorrect &&
          answer.chosenOption !== '' &&
          targetQuestionIdSet.has(answer.questionId.toString()),
      )
      .map((answer) => ({
        questionId: answer.questionId.toString(),
        snapshot: answer.questionSnapshot,
      }));

    if (wrongData.length > 0) {
      await this.wrongQuestionsService.addWrongQuestions(
        userId,
        wrongData,
        examId,
      );
    }
  }

  /**
   * Chuẩn hóa response lịch sử thi sau khi populate examId.
   */
  private mapHistoryResponse(
    history: ExamHistoryDocument,
  ): ExamHistoryResponseDto {
    const exam = history.examId as unknown as PopulatedExam;

    return {
      id: history._id.toString(),
      examId: exam?._id?.toString() || history.examId?.toString(),
      examName: exam?.name || history.examName || 'Deleted Exam',
      type: history.type || ExamHistoryType.STANDARD,
      score: history.score,
      isPassed: history.isPassed,
      totalQuestions: history.totalQuestions,
      correctCount: history.correctQuestions,
      timeTakenSeconds: history.timeTakenSeconds || 0,
      submissionTime: history.submittedAt,
      examStatus: history.examStatus || ExamStatus.ACTIVE,
    };
  }

  private async loadHistoryDetail(historyId: string) {
    const result =
      await this.examRepository.findHistoryDetailWithQuestions(historyId);

    if (!result || result.length === 0) {
      throw new NotFoundException('Không tìm thấy dữ liệu lịch sử bài làm.');
    }

    return result[0];
  }

  private assertValidObjectId(id: string, message: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(message);
    }
  }
}

