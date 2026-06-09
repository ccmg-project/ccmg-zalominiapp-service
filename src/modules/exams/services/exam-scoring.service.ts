import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { SubmitExamDto } from '../dto/submit-exam.dto';
import { Exam, ExamQuestion } from '../schemas/exam.schema';
import {
  Question,
  QuestionDocument,
} from '../../question/schemas/question.schema';
import { ExamScoringResult } from '../interfaces/exam-scoring.interface';

@Injectable()
export class ExamScoringService {
  constructor(
    @InjectModel(Question.name)
    private readonly questionModel: Model<QuestionDocument>,
  ) {}

  /**
   * Chấm điểm bài thi dựa trên đáp án đúng đang lưu trong DB để frontend không tự quyết định điểm.
   */
  async scoreSubmission(
    exam: Pick<Exam, 'questions'>,
    submitExamDto: SubmitExamDto,
  ): Promise<ExamScoringResult> {
    const targetQuestionIds = this.resolveTargetQuestionIds(
      exam.questions,
      submitExamDto.questionOrder,
    );
    const targetQuestionIdSet = new Set(
      targetQuestionIds.map((questionId) => questionId.toString()),
    );
    const questionMap = await this.loadQuestionMap(
      exam.questions,
      submitExamDto,
    );

    let correctCount = 0;
    const evaluatedAnswers = submitExamDto.userAnswers.map((answer) => {
      const question = questionMap.get(answer.questionId);
      if (!question) {
        throw new BadRequestException(
          `Câu hỏi ${answer.questionId} không tồn tại trong hệ thống.`,
        );
      }

      const correctOption = (question.options || []).find(
        (option) => option.isCorrect,
      );
      const chosenOption = answer.chosenOption || '';
      const isCorrect = chosenOption === correctOption?.key;

      // Chỉ cộng điểm cho câu hỏi thuộc đúng đề/phiên thi hiện tại.
      if (isCorrect && targetQuestionIdSet.has(answer.questionId)) {
        correctCount += 1;
      }

      return {
        questionId: question._id,
        chosenOption,
        isCorrect,
        displayOrder: answer.displayOrder || [],
        questionSnapshot: {
          content: question.content,
          audioKey: question.audioKey,
          options: (question.options || []).map((option) => ({
            key: option.key,
            text: option.text,
            isCorrect: option.isCorrect,
            audioKey: option.audioKey,
          })),
          explanation: question.explanation,
        },
        questionStatus: question.status,
      };
    });

    const totalQuestions = targetQuestionIds.length;
    const score =
      totalQuestions > 0
        ? Math.round((correctCount / totalQuestions) * 100)
        : 0;

    return {
      score,
      correctCount,
      totalQuestions,
      isPassed: score >= 70,
      evaluatedAnswers,
      targetQuestionIds,
      targetQuestionIdSet,
    };
  }

  /**
   * Ưu tiên thứ tự câu hỏi frontend đã hiển thị; nếu không có thì dùng cấu trúc đề đang lưu.
   */
  private resolveTargetQuestionIds(
    examQuestions: ExamQuestion[],
    questionOrder?: string[],
  ): Types.ObjectId[] {
    if (questionOrder?.length) {
      return questionOrder.map((questionId) => {
        if (!Types.ObjectId.isValid(questionId)) {
          throw new BadRequestException('Thứ tự câu hỏi chứa ID không hợp lệ.');
        }
        return new Types.ObjectId(questionId);
      });
    }

    return examQuestions.map((question) =>
      this.toObjectId(question.questionId),
    );
  }

  /**
   * Gom toàn bộ ID liên quan để truy vấn question một lần, tránh query lặp khi chấm bài.
   */
  private async loadQuestionMap(
    examQuestions: ExamQuestion[],
    submitExamDto: SubmitExamDto,
  ) {
    const userAnswerIds = submitExamDto.userAnswers.map(
      (answer) => answer.questionId,
    );
    const examQuestionIds = examQuestions.map((question) =>
      this.toObjectId(question.questionId).toString(),
    );
    const orderIds = submitExamDto.questionOrder || [];
    const uniqueIds = Array.from(
      new Set([...userAnswerIds, ...orderIds, ...examQuestionIds]),
    ).filter((questionId) => Types.ObjectId.isValid(questionId));

    const questions = await this.questionModel
      .find({ _id: { $in: uniqueIds.map((id) => new Types.ObjectId(id)) } })
      .lean()
      .exec();

    return new Map(
      questions.map((question) => [question._id.toString(), question]),
    );
  }

  /**
   * Chuẩn hóa ID câu hỏi để dùng được cả dữ liệu ObjectId và dữ liệu đã populate.
   */
  private toObjectId(value: unknown): Types.ObjectId {
    const rawId =
      value && typeof value === 'object' && '_id' in value
        ? (value as { _id: unknown })._id
        : value;
    const questionId = String(rawId ?? '');
    if (!Types.ObjectId.isValid(questionId)) {
      throw new BadRequestException('Đề thi chứa ID câu hỏi không hợp lệ.');
    }

    return new Types.ObjectId(questionId);
  }
}
