import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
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
import { WrongQuestionsService } from 'src/wrong-questions/services/wrong-questions.service';
import { QuestionService } from 'src/question/services/question.service';

// Interface dành riêng cho dữ liệu Exam sau khi được populate
interface PopulatedExam {
  _id: Types.ObjectId;
  name: string;
}

@Injectable()
export class ExamService {
  constructor(
    private readonly examRepository: ExamRepository,
    @InjectModel(Question.name) private questionModel: Model<QuestionDocument>,
    @InjectModel(ExamHistory.name)
    private examHistoryModel: Model<ExamHistoryDocument>,
    private readonly wrongQuestionsService: WrongQuestionsService,
    private readonly questionService: QuestionService,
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
    const { userAnswers, startedAt, timeTakenSeconds, questionOrder } =
      submitExamDto;
    const examId = targetExamId;

    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('ID người dùng không hợp lệ');
    }
    if (!Types.ObjectId.isValid(examId)) {
      throw new BadRequestException('ID đề thi không hợp lệ');
    }

    const exam = await this.examRepository.findById(examId);
    if (!exam) {
      throw new NotFoundException('Không tìm thấy đề thi');
    }

    // Lấy danh sách câu hỏi thực tế từ DB để đảm bảo tính chính xác (Snapshot)
    // Ưu tiên lấy theo questionOrder nếu có, nếu không lấy theo cấu trúc đề thi
    // Thu thập tất cả ID câu hỏi liên quan để truy vấn một lần
    const userAnswerIds = userAnswers.map((a) => a.questionId);
    const orderIds = questionOrder || [];
    const examQuestionIds = exam.questions.map((q) => q.questionId.toString());

    // Sử dụng Set để lấy danh sách ID duy nhất
    const uniqueIds = Array.from(
      new Set([...userAnswerIds, ...orderIds, ...examQuestionIds]),
    ).filter((id) => Types.ObjectId.isValid(id));

    const dbQuestions = await this.questionModel
      .find({ _id: { $in: uniqueIds.map((id) => new Types.ObjectId(id)) } })
      .lean()
      .exec();

    const questionMap = new Map(dbQuestions.map((q) => [q._id.toString(), q]));

    const targetQuestionIds =
      questionOrder && questionOrder.length > 0
        ? questionOrder.map((id) => new Types.ObjectId(id))
        : exam.questions.map((q) => q.questionId);

    const targetQuestionIdSet = new Set(
      targetQuestionIds.map((id) => id.toString()),
    );

    let correctCount = 0;
    const evaluatedAnswers = userAnswers.map((answer) => {
      const dbQuestion = questionMap.get(answer.questionId);
      if (!dbQuestion) {
        throw new BadRequestException(
          `Câu hỏi ${answer.questionId} không tồn tại trong hệ thống`,
        );
      }

      const correctOption = dbQuestion.options.find((o) => o.isCorrect);
      const isCorrect = answer.chosenOption === correctOption?.key;

      // Chỉ tính điểm nếu câu hỏi này nằm trong danh sách câu hỏi của đề thi/phiên thi này
      if (isCorrect && targetQuestionIdSet.has(answer.questionId)) {
        correctCount++;
      }

      // Tạo snapshot cho câu hỏi tại thời điểm làm bài
      return {
        questionId: dbQuestion._id,
        chosenOption: answer.chosenOption || '',
        isCorrect,
        displayOrder: answer.displayOrder || [],
        questionSnapshot: {
          content: dbQuestion.content,
          audioKey: dbQuestion.audioKey,
          options: dbQuestion.options.map((o) => ({
            key: o.key,
            text: o.text,
            isCorrect: o.isCorrect,
            audioKey: (o as any).audioKey,
          })),
          explanation: dbQuestion.explanation,
        },
        questionStatus: dbQuestion.status,
      };
    });

    const totalQuestions = targetQuestionIds.length;
    const score =
      totalQuestions > 0
        ? Math.round((correctCount / totalQuestions) * 100)
        : 0;
    const isPassed = score >= 70;

    const history = new this.examHistoryModel({
      userId: new Types.ObjectId(userId),
      examId: new Types.ObjectId(examId),
      score,
      totalQuestions,
      correctQuestions: correctCount,
      isPassed,
      timeTakenSeconds,
      answers: evaluatedAnswers,
      startedAt: startedAt ? new Date(startedAt) : new Date(),
      submittedAt: new Date(),
      questionOrder: targetQuestionIds,
      examStatus: exam.status,
    });

    await history.save();

    const wrongData = evaluatedAnswers
      .filter(
        (answer) =>
          answer.isCorrect === false &&
          answer.chosenOption !== '' && // Chỉ lưu vào danh sách sai nếu user thực sự có chọn đáp án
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

    // Lọc các câu hỏi trả lời đúng để xóa khỏi danh sách câu hỏi sai
    const correctQuestionIds = evaluatedAnswers
      .filter(
        (answer) =>
          answer.isCorrect === true &&
          targetQuestionIdSet.has(answer.questionId.toString()),
      )
      .map((answer) => answer.questionId.toString());

    if (correctQuestionIds.length > 0) {
      await this.wrongQuestionsService.deleteByQuestionIds(
        userId,
        correctQuestionIds,
      );
    }


    return {
      examId: examId,
      examName: exam.name,
      historyId: history._id.toString(),
      score,
      isPassed,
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
      // Ép kiểu examId sang PopulatedExam để TypeScript hiểu
      const exam = history.examId as unknown as PopulatedExam;

      return {
        id: history._id.toString(),
        examId: exam?._id?.toString() || history.examId?.toString(),
        examName: exam?.name || 'Deleted Exam',
        score: history.score,
        isPassed: history.isPassed,
        totalQuestions: history.totalQuestions,
        correctCount: history.correctQuestions,
        timeTakenSeconds: history.timeTakenSeconds || 0,
        submissionTime: history.submittedAt,
        examStatus: history.examStatus || 'active',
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
      const exam = history.examId as unknown as PopulatedExam;
      return {
        id: history._id.toString(),
        examId: exam?._id?.toString() || history.examId?.toString(),
        examName: exam?.name || 'Deleted Exam',
        score: history.score,
        isPassed: history.isPassed,
        totalQuestions: history.totalQuestions,
        correctCount: history.correctQuestions,
        timeTakenSeconds: history.timeTakenSeconds || 0,
        submissionTime: history.submittedAt,
        examStatus: history.examStatus || 'active',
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

  async getHistoryDetail(historyId: string, userId: string): Promise<any> {
    if (!Types.ObjectId.isValid(historyId)) {
      throw new BadRequestException('ID lịch sử bài làm không hợp lệ');
    }
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('ID người dùng không hợp lệ');
    }

    const result = await this.examRepository.findHistoryDetailWithQuestions(
      historyId,
    );

    if (!result || result.length === 0) {
      throw new NotFoundException(
        'Khong tim thay du lieu lich su bai lam',
      );
    }

    const historyDetail = result[0];
    if (historyDetail.userId?.toString() !== userId) {
      throw new ForbiddenException(
        'Ban khong co quyen xem chi tiet bai lam nay',
      );
    }

    delete historyDetail.userId;
    historyDetail.details = await this.questionService.appendPresignedUrls(
      historyDetail.details,
    );

    return historyDetail;
  }

  async getHistoryDetailForAdmin(historyId: string): Promise<any> {
    if (!Types.ObjectId.isValid(historyId)) {
      throw new BadRequestException('ID lich su bai lam khong hop le');
    }

    const result = await this.examRepository.findHistoryDetailWithQuestions(
      historyId,
    );

    if (!result || result.length === 0) {
      throw new NotFoundException(
        'Khong tim thay du lieu lich su bai lam',
      );
    }

    const historyDetail = result[0];
    historyDetail.details = await this.questionService.appendPresignedUrls(
      historyDetail.details,
    );

    return historyDetail;
  }
}
