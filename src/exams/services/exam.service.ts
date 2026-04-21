import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { ExamRepository } from '../repositories/exam.repository';
import { CreateExamDto } from '../dto/create-exam.dto';
import { UpdateExamDto } from '../dto/update-exam.dto';
import { Exam, ExamCategory } from '../schemas/exam.schema';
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
import { WrongQuestionsService } from 'src/wrong-questions/services/wrong-questions/wrong-questions.service';

@Injectable()
export class ExamService {
  constructor(
    private readonly examRepository: ExamRepository,
    @InjectModel(Question.name) private questionModel: Model<QuestionDocument>,
    @InjectModel(ExamHistory.name)
    private examHistoryModel: Model<ExamHistoryDocument>,
    private readonly wrongQuestionsService: WrongQuestionsService,
  ) {}

  async createExam(createExamDto: CreateExamDto): Promise<Exam> {
    const examData = {
      ...createExamDto,
      questions: createExamDto.questions.map((q) => ({
        order: q.order,
        questionId: new Types.ObjectId(q.questionId),
      })),
    };
    return this.examRepository.create(examData);
  }

  async getAllExams(): Promise<Exam[]> {
    return this.examRepository.findAll();
  }

  async getExamsByCategory(category: ExamCategory): Promise<Exam[]> {
    return this.examRepository.findByCategory(category);
  }

  async getExamById(id: string): Promise<Exam> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID đề thi không hợp lệ');
    }
    const exam = await this.examRepository.findById(id);
    if (!exam) {
      throw new NotFoundException(`Không tìm thấy đề thi với ID ${id}`);
    }
    return exam;
  }

  async updateExam(id: string, updateExamDto: UpdateExamDto): Promise<Exam> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID đề thi không hợp lệ');
    }
    const updateData: any = { ...updateExamDto };

    if (updateExamDto.questions) {
      updateData.questions = updateExamDto.questions.map((q) => ({
        order: q.order,
        questionId: new Types.ObjectId(q.questionId),
      }));
    }

    const updated = await this.examRepository.update(id, updateData);
    if (!updated) {
      throw new NotFoundException(`Không tìm thấy đề thi với ID ${id}`);
    }
    return updated;
  }

  async deleteExam(id: string): Promise<void> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID đề thi không hợp lệ');
    }
    const result = await this.examRepository.delete(id);
    if (!result) {
      throw new NotFoundException(`Không tìm thấy đề thi với ID ${id}`);
    }
  }

  async submitExam(
    userId: string,
    targetExamId: string,
    submitExamDto: SubmitExamDto,
  ): Promise<any> {
    const {
      userAnswers,
      startedAt,
      correctCount, // Lấy trực tiếp từ client
      totalQuestions, // Lấy trực tiếp từ client
      timeTakenSeconds,
    } = submitExamDto;
    const examId = targetExamId;

    if (!Types.ObjectId.isValid(userId))
      throw new BadRequestException('ID người dùng không hợp lệ');
    if (!Types.ObjectId.isValid(examId))
      throw new BadRequestException('ID đề thi không hợp lệ');

    const exam = await this.examRepository.findById(examId);
    if (!exam) throw new NotFoundException('Không tìm thấy đề thi');

    // Tính điểm dựa trên số liệu client gửi lên (Firebase style)
    const score = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

    // Vẫn cần check DB để biết chính xác CÂU NÀO sai để đưa vào Mistake Bank
    const questionIds = userAnswers.map(a => new Types.ObjectId(a.questionId));
    const questions = await this.questionModel.find({ _id: { $in: questionIds } }).exec();
    const questionMap = new Map(questions.map(q => [q._id.toString(), q]));
    
    const missingQuestions: string[] = [];
    const evaluatedAnswers = userAnswers.map((answer) => {
      const dbQuestion = questionMap.get(answer.questionId);
      
      // Kiểm tra đáp án đúng từ mảng options
      const isCorrect = dbQuestion?.options.find(o => o.key === answer.chosenOption)?.isCorrect === true;
      
      if (!isCorrect) missingQuestions.push(answer.questionId);

      return {
        questionId: new Types.ObjectId(answer.questionId),
        chosenOption: answer.chosenOption,
        isCorrect,
        displayOrder: answer.displayOrder || [],
      };
    });

    // Lưu các câu sai vào Mistake Bank
    if (missingQuestions.length > 0) {
      await this.wrongQuestionsService.addWrongQuestions(userId, missingQuestions, examId);
    }

    // Lưu lịch sử
    const history = new this.examHistoryModel({
      userId: new Types.ObjectId(userId),
      examId: new Types.ObjectId(examId),
      score,
      totalQuestions,
      correctQuestions: correctCount,
      timeTakenSeconds,
      answers: evaluatedAnswers,
      startedAt: startedAt ? new Date(startedAt) : new Date(),
      submittedAt: new Date(),
      questionOrder: submitExamDto.questionOrder
        ? submitExamDto.questionOrder.map((id) => new Types.ObjectId(id))
        : undefined,
    });

    await history.save();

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
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('ID người dùng không hợp lệ');
    }

    const histories = await this.examHistoryModel
      .find({ userId: new Types.ObjectId(userId) })
      .populate('examId', 'name')
      .sort({ submittedAt: -1 })
      .exec();

    return histories.map((history) => {
      const exam = history.examId as any;

      return {
        id: history._id.toString(),
        examId: exam?._id?.toString() || history.examId.toString(),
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
    if (!Types.ObjectId.isValid(userId))
      throw new BadRequestException('ID người dùng không hợp lệ');
    if (!Types.ObjectId.isValid(examId))
      throw new BadRequestException('ID đề thi không hợp lệ');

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
        examId: exam?._id?.toString() || history.examId.toString(),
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
      throw new BadRequestException('ID người dùng không hợp lệ');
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

  async getHistoryDetail(historyId: string, userId: string): Promise<any> {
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

