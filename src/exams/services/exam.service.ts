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

  async submitExam(userId: string, targetExamId: string, submitExamDto: SubmitExamDto) {
    const { answers, startedAt } = submitExamDto;
    const examId = targetExamId;

    // Validate ObjectIDs to prevent crashes
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid User ID');
    }
    if (!Types.ObjectId.isValid(examId)) {
      throw new BadRequestException('Invalid Exam ID');
    }

    // 1. Fetch Exam and validate existence
    const exam = await this.examRepository.findById(examId);
    if (!exam) {
      throw new NotFoundException('Exam not found');
    }

    // 2. Fetch all related questions to get correct answers
    const questionIds = answers.map((a) => a.questionId);
    const questions = await this.questionModel.find({
      _id: { $in: questionIds },
    });

    const questionMap = new Map<string, QuestionDocument>();
    questions.forEach((q) => questionMap.set(q._id.toString(), q));

    // 3. Calculate Score
    let correctCount = 0;
    const evaluatedAnswers = answers.map((answer) => {
      const question = questionMap.get(answer.questionId);
      let isCorrect = false;

      if (question) {
        const correctOption = question.options.find((opt) => opt.isCorrect);
        if (correctOption && correctOption.key === answer.chosenOption) {
          isCorrect = true;
          correctCount++;
        }
      }

      return {
        questionId: new Types.ObjectId(answer.questionId),
        chosenOption: answer.chosenOption,
        isCorrect,
        displayOrder: answer.displayOrder,
      };
    });

    const totalQuestions = exam.questions.length; // Use total questions from exam definition or submitted answer count? usually exam definition.
    // However, here we only have answers submitted. Ideally we should check if all questions are answered or map against exam.questions.
    // For simplicity, let's assume totalQuestions is equivalent to the length of exam.questions

    // Recalculate based on actual exam questions to ensure no missing questions
    // But for this specific requirement "Tiếp nhận, truy vấn đáp án đúng từ Database, so sánh và tính điểm",
    // assuming the frontend sends all answers or we just score what is sent.
    // Let's stick to scoring based on submitted answers matched against DB.

    // Better approach: Use exam.questions length as total.
    const score = Math.round((correctCount / totalQuestions) * 100);

    // 4. Save History
    const history = new this.examHistoryModel({
      userId: new Types.ObjectId(userId),
      examId: new Types.ObjectId(examId),
      score,
      totalQuestions,
      correctQuestions: correctCount,
      answers: evaluatedAnswers,
      startedAt: startedAt ? new Date(startedAt) : new Date(),
      submittedAt: new Date(),
      questionOrder: submitExamDto.questionOrder
        ? submitExamDto.questionOrder.map((id) => new Types.ObjectId(id))
        : undefined,
    });

    await history.save();

    // 5. Construct Detailed Result for Frontend
    const detailedAnswers = evaluatedAnswers.map((ans) => {
      const question = questionMap.get(ans.questionId.toString());
      if (!question) {
        return {
          questionId: ans.questionId.toString(),
          questionContent: 'Deleted Question',
          userAnswer: ans.chosenOption,
          correctAnswer: '?',
          isCorrect: false,
        };
      }

      const selectedOpt = question.options.find(
        (o) => o.key === ans.chosenOption,
      );
      const correctOpt = question.options.find((o) => o.isCorrect);

      return {
        questionId: ans.questionId.toString(),
        questionContent: question.content,
        userAnswer: selectedOpt
          ? `${selectedOpt.key}. ${selectedOpt.text}`
          : ans.chosenOption,
        correctAnswer: correctOpt
          ? `${correctOpt.key}. ${correctOpt.text}`
          : '?',
        isCorrect: ans.isCorrect,
      };
    });

    // 6. Return Result
    const isPassed = score >= 70; // Logic pass rate giống với Dashboard Statistics
    
    return {
      examId,
      examName: exam.name,
      score,
      isPassed,
      percentage: score,
      correctQuestions: correctCount,
      totalQuestions,
      answers: detailedAnswers,
      historyId: history._id,
    };
  }
  
  async getMyHistory(userId: string): Promise<ExamHistoryResponseDto[]> {
    if (!Types.ObjectId.isValid(userId)) {
      return [];
    }

    const histories = await this.examHistoryModel
      .find({ userId: new Types.ObjectId(userId) })
      .populate('examId', 'name')
      .sort({ submittedAt: -1 })
      .limit(20)
      .exec();

    return histories.map((history) => {
      const exam = history.examId as any;

      return {
        id: history._id.toString(),
        examId: exam?._id?.toString() || '', // ← thêm để client cross-reference
        examName: exam?.name || 'Chưa có bài thi nào!',
        score: history.score,
        totalQuestions: history.totalQuestions,
        correctQuestions: history.correctQuestions,
        wrongQuestions: history.totalQuestions - history.correctQuestions,
        startedAt: history.startedAt,
        submittedAt: history.submittedAt,
      };
    });
  }

  async getMyHistoryByExam(userId: string, examId: string): Promise<any[]> {
    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(examId)) {
      return [];
    }

    const histories = await this.examHistoryModel
      .find({
        userId: new Types.ObjectId(userId),
        examId: new Types.ObjectId(examId),
      })
      .sort({ submittedAt: -1 })
      .limit(5)
      .exec();

    return histories.map((history) => ({
      id: history._id.toString(),
      score: history.score,
      totalQuestions: history.totalQuestions,
      correctQuestions: history.correctQuestions,
      wrongQuestions: history.totalQuestions - history.correctQuestions,
      startedAt: history.startedAt,
      submittedAt: history.submittedAt,
    }));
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
