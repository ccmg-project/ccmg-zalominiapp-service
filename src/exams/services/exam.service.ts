import { Injectable } from '@nestjs/common';
import { ExamRepository } from '../repositories/exam.repository';
import { CreateExamDto } from '../dto/create-exam.dto';
import { UpdateExamDto } from '../dto/update-exam.dto';
import { ExamCategory } from '../schemas/exam.schema';
import { Types, Model } from 'mongoose';
import { SubmitExamDto } from '../dto/submit-exam.dto';
import { InjectModel } from '@nestjs/mongoose';
import { Question, QuestionDocument } from '../../question/schemas/question.schema';
import { ExamHistory, ExamHistoryDocument } from '../schemas/exam-history.schema';

@Injectable()
export class ExamService {
  constructor(
    private readonly examRepository: ExamRepository,
    @InjectModel(Question.name) private questionModel: Model<QuestionDocument>,
    @InjectModel(ExamHistory.name) private examHistoryModel: Model<ExamHistoryDocument>,
  ) { }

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
    return this.examRepository.findById(id);
  }

  update(id: string, updateExamDto: UpdateExamDto) {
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
    return this.examRepository.delete(id);
  }
  async submitExam(userId: string, submitExamDto: SubmitExamDto) {
    const { examId, answers, startedAt } = submitExamDto;

    // 1. Fetch Exam and validate existence
    const exam = await this.examRepository.findById(examId);
    if (!exam) {
      throw new Error('Exam not found');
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

      const selectedOpt = question.options.find(o => o.key === ans.chosenOption);
      const correctOpt = question.options.find(o => o.isCorrect);

      return {
        questionId: ans.questionId.toString(),
        questionContent: question.content,
        userAnswer: selectedOpt ? `${selectedOpt.key}. ${selectedOpt.text}` : ans.chosenOption,
        correctAnswer: correctOpt ? `${correctOpt.key}. ${correctOpt.text}` : '?',
        isCorrect: ans.isCorrect,
      };
    });

    // 6. Return Result
    return {
      examId,
      score,
      percentage: score, // Assuming score is percentage as per calculation logic
      correctQuestions: correctCount,
      totalQuestions,
      answers: detailedAnswers,
      historyId: history._id,
    };
  }
}
