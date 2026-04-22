import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { ExamRepository } from '../repositories/exam.repository';
import { CreateExamDto } from '../dto/create-exam.dto';
import { UpdateExamDto } from '../dto/update-exam.dto';
import { ExamCategory } from '../schemas/exam.schema';
import { Types, Model } from 'mongoose';
import { SubmitExamDto } from '../dto/submit-exam.dto';
import { ExamHistoryResponseDto } from '../dto/get-exam-history.dto';
import { InjectModel } from '@nestjs/mongoose';
import {
  Question,
  QuestionDocument,
} from '../../question/schemas/question.schema';
import {
  ExamHistory,
  ExamHistoryDocument,
} from '../schemas/exam-history.schema';
import { ExamStatisticsResponseDto } from '../dto/exam-statistics-response.dto';

@Injectable()
export class ExamService {
  constructor(
    private readonly examRepository: ExamRepository,
    @InjectModel(Question.name) private questionModel: Model<QuestionDocument>,
    @InjectModel(ExamHistory.name)
    private examHistoryModel: Model<ExamHistoryDocument>,
  ) {}

  create(createExamDto: CreateExamDto) {
    const examData = {
      ...createExamDto,
      questions: createExamDto.questions.map((q) => ({
        order: q.order,
        questionId: new Types.ObjectId(q.questionId),
      })),
    };
    return this.examRepository.create(examData);
  }

  findAll() {
    return this.examRepository.findAll();
  }

  findByCategory(category: ExamCategory) {
    return this.examRepository.findByCategory(category);
  }

  findOne(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException(`Exam with ID ${id} not found (Invalid ID)`);
    }
    return this.examRepository.findById(id);
  }

  update(id: string, updateExamDto: UpdateExamDto) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException(`Exam with ID ${id} not found (Invalid ID)`);
    }
    const updateData: any = { ...updateExamDto };

    if (updateExamDto.questions) {
      updateData.questions = updateExamDto.questions.map((q) => ({
        order: q.order,
        questionId: new Types.ObjectId(q.questionId),
      }));
    }

    return this.examRepository.update(id, updateData);
  }

  remove(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException(`Exam with ID ${id} not found (Invalid ID)`);
    }
    return this.examRepository.delete(id);
  }

  async submitExam(
    userId: string,
    targetExamId: string,
    submitExamDto: SubmitExamDto,
  ) {
    const {
      userAnswers,
      startedAt,
      correctCount,
      totalQuestions,
      timeTakenSeconds,
    } = submitExamDto;
    const examId = targetExamId;

    // Validate ObjectIDs
    if (!Types.ObjectId.isValid(userId))
      throw new BadRequestException('Invalid User ID');
    if (!Types.ObjectId.isValid(examId))
      throw new BadRequestException('Invalid Exam ID');

    // 1. Fetch Exam
    const exam = await this.examRepository.findById(examId);
    if (!exam) throw new NotFoundException('Exam not found');

    // 2. Score Calculation (Trusting client counts as per "Firebase structure" requirement, but saving evaluated answers for detail)
    const score =
      totalQuestions > 0
        ? Math.round((correctCount / totalQuestions) * 100)
        : 0;

    // Optional: Evaluate answers for history detail if userAnswers is provided
    const evaluatedAnswers = userAnswers.map((answer) => ({
      questionId: new Types.ObjectId(answer.questionId),
      chosenOption: answer.chosenOption,
      isCorrect: false, // We'd need to fetch questions to verify this properly
      displayOrder: answer.displayOrder || [],
    }));

    // 3. Save History
    const history = new this.examHistoryModel({
      userId: new Types.ObjectId(userId),
      examId: new Types.ObjectId(examId),
      score,
      totalQuestions: totalQuestions,
      correctQuestions: correctCount,
      timeTakenSeconds: timeTakenSeconds,
      answers: evaluatedAnswers,
      startedAt: startedAt ? new Date(startedAt) : new Date(),
      submittedAt: new Date(),
      questionOrder: submitExamDto.questionOrder
        ? submitExamDto.questionOrder.map((id) => new Types.ObjectId(id))
        : undefined,
    });

    await history.save();

    // 4. Return Result
    return {
      examId: examId,
      examName: exam.name,
      score,
      isPassed: score >= 70,
      correctCount,
      totalQuestions,
      timeTakenSeconds,
    };
  }

  async getMyHistory(userId: string): Promise<ExamHistoryResponseDto[]> {
    if (!Types.ObjectId.isValid(userId)) return [];

    const histories = await this.examHistoryModel
      .find({ userId: new Types.ObjectId(userId) })
      .populate('examId', 'name')
      .sort({ submittedAt: -1 })
      .exec();

    return histories.map((history) => {
      const exam = history.examId as any;

      return {
        id: history._id.toString(),
        examId: exam?._id?.toString() || history.examId?.toString(),
        examName: exam?.name || 'Deleted Exam',
        score: history.score,
        totalQuestions: history.totalQuestions,
        correctCount: history.correctQuestions,
        timeTakenSeconds: history.timeTakenSeconds || 0,
        submissionTime: history.submittedAt,
      };
    });
  }

  async getMyHistoryByExam(
    userId: string,
    examId: string,
  ): Promise<ExamHistoryResponseDto[]> {
    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(examId))
      return [];

    const histories = await this.examHistoryModel
      .find({
        userId: new Types.ObjectId(userId),
        examId: new Types.ObjectId(examId),
      })
      .populate('examId', 'name')
      .sort({ submittedAt: -1 })
      .exec();

    return histories.map((history) => {
      const exam = history.examId as any;
      return {
        id: history._id.toString(),
        examId: exam?._id?.toString() || history.examId?.toString(),
        examName: exam?.name || 'Deleted Exam',
        score: history.score,
        totalQuestions: history.totalQuestions,
        correctCount: history.correctQuestions,
        timeTakenSeconds: history.timeTakenSeconds || 0,
        submissionTime: history.submittedAt,
      };
    });
  }

  async getExamStatistics(userId: string): Promise<ExamStatisticsResponseDto> {
    if (!Types.ObjectId.isValid(userId)) {
      return { totalExams: 0, averageScore: 0, passRate: 0 };
    }

    const stats = await this.examHistoryModel.aggregate([
      {
        $match: { userId: new Types.ObjectId(userId) },
      },
      {
        $group: {
          _id: null,
          totalExams: { $sum: 1 },
          avgScore: { $avg: '$score' },
          passedExams: {
            $sum: { $cond: [{ $gte: ['$score', 70] }, 1, 0] },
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
    if (!Types.ObjectId.isValid(historyId)) {
      throw new BadRequestException('ID lịch sử bài làm không hợp lệ');
    }
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('ID người dùng không hợp lệ');
    }

    const result = await this.examRepository.findHistoryDetailWithQuestions(
      historyId,
      userId,
    );

    if (!result || result.length === 0) {
      throw new NotFoundException(
        'Không tìm thấy dữ liệu hoặc bạn không có quyền xem chi tiết bài làm này',
      );
    }

    return result[0];
  }
}
