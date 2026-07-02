import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { QuestionService } from 'src/modules/questions/services/question.service';
import { WrongQuestionsService } from 'src/modules/wrong-questions/services/wrong-questions.service';
import { SubmitExamDto } from '../../exams/dto/submit-exam.dto';
import { ExamScoringResult } from '../../exams/interfaces/exam-scoring.interface';
import {
  ExamHistory,
  ExamHistoryDocument,
  ExamHistoryType,
  QuestionSnapshot,
} from '../../exams/schemas/exam-history.schema';
import { ExamCategory, ExamStatus } from '../../exams/schemas/exam.schema';
import { ExamScoringService } from '../../exams/services/exam-scoring.service';
import {
  Question,
  QuestionDocument,
  QuestionStatus,
} from '../../questions/schemas/question.schema';
import {
  CreateCustomExamDto,
  SubmitCustomExamDto,
} from '../dto/create-custom-exam.dto';
import { CustomExam, CustomExamDocument } from '../schemas/custom-exam.schema';
import { RankingEventType } from 'src/modules/ranking/interfaces/ranking.interface';
import { RankingService } from 'src/modules/ranking/services/ranking.service';

interface TopicRule {
  topicNumbers: number[];
  count: number;
  mandatoryPerTopic?: boolean;
}

type QuestionTopic = { topicNumber?: number | null };

const DEFAULT_TIME_MINUTES = 120;

@Injectable()
export class CustomExamService {
  constructor(
    @InjectModel(Question.name)
    private readonly questionModel: Model<QuestionDocument>,
    @InjectModel(ExamHistory.name)
    private readonly examHistoryModel: Model<ExamHistoryDocument>,
    @InjectModel(CustomExam.name)
    private readonly customExamModel: Model<CustomExamDocument>,
    private readonly examScoringService: ExamScoringService,
    private readonly questionService: QuestionService,
    private readonly wrongQuestionsService: WrongQuestionsService,
    private readonly rankingService: RankingService,
  ) {}

  async create(userId: string, dto: CreateCustomExamDto, lang?: string) {
    this.validateObjectId(userId, 'ID nguoi dung khong hop le.');

    const userObjectId = new Types.ObjectId(userId);
    const existingCustomExam = await this.customExamModel
      .exists({ userId: userObjectId })
      .exec();
    if (existingCustomExam) {
      throw new BadRequestException(
        'Ban da co de thi tuy chinh. Vui long xoa de cu truoc khi tao de moi.',
      );
    }

    const questionIds = await this.generateQuestions(dto.category);
    const questions = await this.loadQuestionsInOrder(questionIds);
    const questionsWithAudio = await this.questionService.appendPresignedUrls(
      questions,
      lang,
    );
    const name = dto.name?.trim() || this.getGeneratedName();
    const time = dto.time ?? DEFAULT_TIME_MINUTES;
    const customExam = await new this.customExamModel({
      userId: userObjectId,
      name,
      category: dto.category,
      time,
      status: ExamStatus.ACTIVE,
      questionOrder: questionIds,
    }).save();

    return {
      id: customExam._id.toString(),
      name,
      category: dto.category,
      time,
      status: ExamStatus.ACTIVE,
      questionOrder: questionIds.map((questionId) => questionId.toString()),
      questions: questionsWithAudio.map((question, index) => ({
        order: index + 1,
        _id: questionIds[index].toString(),
        questionId: question,
      })),
    };
  }

  async submit(userId: string, dto: SubmitCustomExamDto, lang?: string) {
    this.validateObjectId(userId, 'ID nguoi dung khong hop le.');
    const customExam = await this.loadUserCustomExam(userId);
    this.validateSubmittedCustomExam(customExam, dto);
    await this.validateCustomQuestionOrder(dto.category, dto.questionOrder);

    const syntheticExamId = customExam._id as Types.ObjectId;
    const scoringResult = await this.examScoringService.scoreSubmission(
      {
        questions: dto.questionOrder.map((questionId, index) => ({
          order: index + 1,
          questionId: new Types.ObjectId(questionId),
        })),
      },
      this.toSubmitExamDto(dto),
      lang,
    );

    const history = new this.examHistoryModel({
      userId: new Types.ObjectId(userId),
      examId: syntheticExamId,
      examName:
        customExam.name || dto.name || this.getDefaultName(dto.category),
      type: ExamHistoryType.CUSTOM,
      category: dto.category,
      score: scoringResult.score,
      totalQuestions: scoringResult.totalQuestions,
      correctQuestions: scoringResult.correctCount,
      isPassed: scoringResult.isPassed,
      timeTakenSeconds: dto.timeTakenSeconds,
      answers: scoringResult.evaluatedAnswers,
      startedAt: dto.startedAt ? new Date(dto.startedAt) : new Date(),
      submittedAt: new Date(),
      questionOrder: scoringResult.targetQuestionIds,
      examStatus: ExamStatus.ACTIVE,
    });
    await history.save();

    await this.saveWrongQuestions(
      userId,
      syntheticExamId.toString(),
      scoringResult,
    );
    await this.customExamModel
      .deleteOne({
        _id: syntheticExamId,
        userId: new Types.ObjectId(userId),
      })
      .exec();

    await this.rankingService.awardPoints({
      userId,
      eventType: RankingEventType.MOCK_EXAM_SUBMIT,
      sourceId: history._id.toString(),
      idempotencyKey: `custom_exam_submit:${history._id.toString()}`,
      metadata: {
        examId: syntheticExamId.toString(),
        score: scoringResult.score,
        correctQuestions: scoringResult.correctCount,
        totalQuestions: scoringResult.totalQuestions,
        isPassed: scoringResult.isPassed,
      },
    });

    if (scoringResult.correctCount > 0) {
      await this.rankingService.awardPoints({
        userId,
        eventType: RankingEventType.CORRECT_QUESTION,
        sourceId: history._id.toString(),
        idempotencyKey: `custom_exam_correct_questions:${history._id.toString()}`,
        metadata: {
          examId: syntheticExamId.toString(),
          historyId: history._id.toString(),
          type: ExamHistoryType.CUSTOM,
          correctCount: scoringResult.correctCount,
          totalQuestions: scoringResult.totalQuestions,
        },
      });
    }

    return {
      examId: syntheticExamId.toString(),
      examName: history.examName,
      type: ExamHistoryType.CUSTOM,
      historyId: history._id.toString(),
      score: scoringResult.score,
      isPassed: scoringResult.isPassed,
      correctCount: scoringResult.correctCount,
      totalQuestions: scoringResult.totalQuestions,
      timeTakenSeconds: dto.timeTakenSeconds,
    };
  }

  async deleteMyCustomExam(userId: string) {
    this.validateObjectId(userId, 'ID nguoi dung khong hop le.');

    const deleted = await this.customExamModel
      .findOneAndDelete({ userId: new Types.ObjectId(userId) })
      .exec();
    if (!deleted) {
      throw new NotFoundException('Khong tim thay de thi tuy chinh de xoa.');
    }

    return { id: deleted._id.toString() };
  }

  private async loadUserCustomExam(
    userId: string,
  ): Promise<CustomExamDocument> {
    const customExam = await this.customExamModel
      .findOne({ userId: new Types.ObjectId(userId) })
      .exec();
    if (!customExam) {
      throw new NotFoundException(
        'Khong tim thay de thi tuy chinh. Vui long tao de truoc khi nop.',
      );
    }

    return customExam;
  }

  private validateSubmittedCustomExam(
    customExam: CustomExamDocument,
    dto: SubmitCustomExamDto,
  ): void {
    if (customExam.category !== dto.category) {
      throw new BadRequestException(
        'Danh muc nop bai khong khop voi de thi tuy chinh da tao.',
      );
    }

    const savedQuestionOrder = customExam.questionOrder.map((questionId) =>
      questionId.toString(),
    );
    const isSameQuestionOrder =
      savedQuestionOrder.length === dto.questionOrder.length &&
      savedQuestionOrder.every(
        (questionId, index) => questionId === dto.questionOrder[index],
      );

    if (!isSameQuestionOrder) {
      throw new BadRequestException(
        'Danh sach cau hoi nop bai khong khop voi de thi tuy chinh da tao.',
      );
    }
  }

  private async generateQuestions(
    category: ExamCategory,
  ): Promise<Types.ObjectId[]> {
    const rules =
      category === ExamCategory.CO_SO
        ? this.getCoSoRules()
        : this.getChuyenMonRules();
    const selected: Types.ObjectId[] = [];

    for (const rule of rules) {
      const questions = rule.mandatoryPerTopic
        ? await this.pickMandatoryByTopic(category, rule.topicNumbers, selected)
        : await this.pickRandomByTopics(
            category,
            rule.topicNumbers,
            rule.count,
            selected,
          );

      selected.push(...questions);
    }

    return selected;
  }

  private getCoSoRules(): TopicRule[] {
    return [
      {
        topicNumbers: this.range(1, 12),
        count: 12,
        mandatoryPerTopic: true,
      },
      { topicNumbers: this.range(1, 3), count: 14 },
      { topicNumbers: this.range(1, 12), count: 14 },
    ];
  }

  private getChuyenMonRules(): TopicRule[] {
    return [
      { topicNumbers: [13], count: 20 },
      { topicNumbers: [14], count: 20 },
    ];
  }

  private async pickMandatoryByTopic(
    category: ExamCategory,
    topicNumbers: number[],
    excludeIds: Types.ObjectId[],
  ): Promise<Types.ObjectId[]> {
    const selected: Types.ObjectId[] = [];

    for (const topicNumber of topicNumbers) {
      const questions = await this.pickRandomByTopics(
        category,
        [topicNumber],
        1,
        [...excludeIds, ...selected],
      );
      selected.push(...questions);
    }

    return selected;
  }

  private async pickRandomByTopics(
    category: ExamCategory,
    topicNumbers: number[],
    count: number,
    excludeIds: Types.ObjectId[],
  ): Promise<Types.ObjectId[]> {
    const excludedObjectIds = excludeIds.map((id) => new Types.ObjectId(id));
    const questions = await this.questionModel
      .aggregate<{ _id: Types.ObjectId }>([
        {
          $match: {
            category,
            status: QuestionStatus.ACTIVE,
            topicNumber: { $in: topicNumbers },
            _id: { $nin: excludedObjectIds },
          },
        },
        { $sample: { size: count } },
        { $project: { _id: 1 } },
      ])
      .exec();

    if (questions.length < count) {
      throw new BadRequestException(
        `Khong du cau hoi cho CD${topicNumbers.join(', CD')}. Can ${count}, hien co ${questions.length}.`,
      );
    }

    return questions.map((question) => question._id);
  }

  private async loadQuestionsInOrder(questionIds: Types.ObjectId[]) {
    const questions = await this.questionModel
      .find({ _id: { $in: questionIds } })
      .exec();
    const questionById = new Map(
      questions.map((question) => [question._id.toString(), question]),
    );

    return questionIds.map((questionId) => {
      const question = questionById.get(questionId.toString());
      if (!question) {
        throw new BadRequestException(
          'Khong tim thay cau hoi trong de tuy chinh.',
        );
      }
      return question;
    });
  }

  private async validateCustomQuestionOrder(
    category: ExamCategory,
    questionOrder: string[],
  ): Promise<void> {
    if (!questionOrder.length) {
      throw new BadRequestException('Danh sach cau hoi khong duoc de trong.');
    }
    if (
      questionOrder.some((questionId) => !Types.ObjectId.isValid(questionId))
    ) {
      throw new BadRequestException('Danh sach cau hoi chua ID khong hop le.');
    }

    const uniqueIds = new Set(questionOrder);
    if (uniqueIds.size !== questionOrder.length) {
      throw new BadRequestException(
        'De thi tuy chinh khong duoc chua cau hoi trung lap.',
      );
    }

    const questions = await this.questionModel
      .find({
        _id: { $in: questionOrder.map((id) => new Types.ObjectId(id)) },
        category,
        status: QuestionStatus.ACTIVE,
      })
      .select('_id topicNumber')
      .lean()
      .exec();

    if (questions.length !== questionOrder.length) {
      throw new BadRequestException(
        'De thi tuy chinh chi duoc nop voi cau hoi active dung danh muc.',
      );
    }

    if (category === ExamCategory.CO_SO) {
      this.validateCoSoComposition(questions);
      return;
    }

    this.validateChuyenMonComposition(questions);
  }

  private validateCoSoComposition(questions: QuestionTopic[]) {
    if (questions.length !== 40) {
      throw new BadRequestException('De Co So phai co 40 cau hoi.');
    }

    const topicCounts = this.countTopics(questions);
    for (const topicNumber of this.range(1, 12)) {
      if (!topicCounts.get(topicNumber)) {
        throw new BadRequestException(
          `De Co So phai co it nhat 1 cau o CD${topicNumber}.`,
        );
      }
    }

    const invalidTopic = questions.find(
      (question) =>
        !question.topicNumber ||
        question.topicNumber < 1 ||
        question.topicNumber > 12,
    );
    if (invalidTopic) {
      throw new BadRequestException('De Co So chi duoc chua cau hoi CD1-CD12.');
    }
  }

  private validateChuyenMonComposition(questions: QuestionTopic[]) {
    if (questions.length !== 40) {
      throw new BadRequestException('De Chuyen Mon phai co 40 cau hoi.');
    }

    const topicCounts = this.countTopics(questions);
    if (topicCounts.get(13) !== 20 || topicCounts.get(14) !== 20) {
      throw new BadRequestException(
        'De Chuyen Mon phai co 20 cau CD13 va 20 cau CD14.',
      );
    }
  }

  private countTopics(questions: QuestionTopic[]) {
    return questions.reduce((acc, question) => {
      if (question.topicNumber) {
        acc.set(question.topicNumber, (acc.get(question.topicNumber) || 0) + 1);
      }
      return acc;
    }, new Map<number, number>());
  }

  private toSubmitExamDto(dto: SubmitCustomExamDto): SubmitExamDto {
    return {
      correctCount: 0,
      totalQuestions: dto.questionOrder.length,
      timeTakenSeconds: dto.timeTakenSeconds,
      userAnswers: dto.userAnswers.map((answer) => ({
        questionId: answer.questionId,
        chosenOption: answer.chosenOption || '',
        displayOrder: answer.displayOrder,
      })),
      startedAt: dto.startedAt,
      questionOrder: dto.questionOrder,
    };
  }

  private async saveWrongQuestions(
    userId: string,
    examId: string,
    scoringResult: ExamScoringResult,
  ): Promise<void> {
    const wrongData = scoringResult.evaluatedAnswers
      .filter(
        (answer) =>
          !answer.isCorrect &&
          answer.chosenOption !== '' &&
          scoringResult.targetQuestionIdSet.has(answer.questionId.toString()),
      )
      .map((answer) => ({
        questionId: answer.questionId.toString(),
        snapshot: answer.questionSnapshot as QuestionSnapshot,
      }));

    if (wrongData.length > 0) {
      await this.wrongQuestionsService.addWrongQuestions(
        userId,
        wrongData,
        examId,
      );
    }
  }

  private getDefaultName(category: ExamCategory): string {
    return category === ExamCategory.CO_SO
      ? 'De thi tuy chinh Co So'
      : 'De thi tuy chinh Chuyen Mon';
  }

  private getGeneratedName(date = new Date()): string {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();

    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');

    return `Bài thi tạo lúc ${hours}:${minutes} ngày ${day}/${month}/${year}`;
  }

  private range(start: number, end: number): number[] {
    return Array.from({ length: end - start + 1 }, (_, index) => start + index);
  }

  private validateObjectId(id: string, message: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(message);
    }
  }
}
