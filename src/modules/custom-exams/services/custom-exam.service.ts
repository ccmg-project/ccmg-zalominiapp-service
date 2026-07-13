import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Connection, Types } from 'mongoose';
import { OutboxWriter } from 'src/common/events';
import { QuestionService } from 'src/modules/questions/public-api';
import { WrongQuestionsService } from 'src/modules/wrong-questions/public-api';
import { SubmitExamDto } from '../../exams/dto/submit-exam.dto';
import {
  EXAM_COMPLETED_EVENT,
  ExamCompletedEvent,
  ExamCategory,
  ExamHistoryType,
  ExamScoringResult,
  ExamScoringService,
  ExamStatus,
} from 'src/modules/exams/public-api';
import { QuestionSnapshot } from 'src/common/schemas/question-snapshot.schema';
import {
  QuestionLanguage,
  QuestionTopicProjection,
} from 'src/modules/questions/public-api';
import {
  CreateCustomExamDto,
  SubmitCustomExamDto,
} from '../dto/create-custom-exam.dto';
import { CustomExamDocument } from '../schemas/custom-exam.schema';
import { CustomExamRepository } from '../repositories/custom-exam.repository';

interface TopicRule {
  topicNumbers: number[];
  count: number;
  mandatoryPerTopic?: boolean;
}

type QuestionTopic = Pick<QuestionTopicProjection, 'topicNumber'>;

const DEFAULT_TIME_MINUTES = 120;
const SUPPORTED_QUESTION_LANGUAGES = Object.values(QuestionLanguage);

@Injectable()
export class CustomExamService {
  constructor(
    private readonly customExamRepository: CustomExamRepository,
    private readonly examScoringService: ExamScoringService,
    private readonly questionService: QuestionService,
    private readonly wrongQuestionsService: WrongQuestionsService,
    private readonly outboxWriter: OutboxWriter,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async create(userId: string, dto: CreateCustomExamDto, lang?: string) {
    this.validateObjectId(userId, 'ID người dùng không hợp lệ.');

    const userObjectId = new Types.ObjectId(userId);
    const existingCustomExam =
      await this.customExamRepository.existsByUserIdAndCategory(
        userObjectId,
        dto.category,
      );
    if (existingCustomExam) {
      throw new BadRequestException(
        'Bạn đã có đề thi tùy chỉnh cho danh mục này. Vui lòng xóa hoặc nộp đề cũ trước khi tạo đề mới.',
      );
    }

    const language = this.normalizeLanguage(lang);
    const questionIds = await this.generateQuestions(dto.category, language);
    const questions = await this.loadQuestionsInOrder(questionIds);
    const questionsWithAudio = await this.questionService.appendPresignedUrls(
      questions,
      lang,
    );
    const name = dto.name?.trim() || this.getGeneratedName();
    const time = dto.time ?? DEFAULT_TIME_MINUTES;
    const customExam = await this.customExamRepository.createCustomExam({
      userId: userObjectId,
      name,
      category: dto.category,
      time,
      status: ExamStatus.ACTIVE,
      questionOrder: questionIds,
    });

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
    this.validateObjectId(userId, 'ID người dùng không hợp lệ.');
    const customExam = await this.loadUserCustomExam(userId, dto.category);
    this.validateSubmittedCustomExam(customExam, dto);
    await this.validateCustomQuestionOrder(dto.category, dto.questionOrder);

    const syntheticExamId = customExam._id;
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

    const historyPayload = {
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
    };

    let history!: Awaited<
      ReturnType<CustomExamRepository['createExamHistory']>
    >;
    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        history = await this.customExamRepository.createExamHistory(
          historyPayload,
          { session },
        );
        await this.customExamRepository.deleteByIdAndUserId(
          syntheticExamId,
          new Types.ObjectId(userId),
          { session },
        );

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
              examId: syntheticExamId.toString(),
              historyId: history._id.toString(),
              examType: ExamHistoryType.CUSTOM,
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
      syntheticExamId.toString(),
      scoringResult,
    );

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

  async deleteMyCustomExam(userId: string, category?: ExamCategory) {
    if (category && !Object.values(ExamCategory).includes(category)) {
      throw new BadRequestException('Danh muc de thi tuy chinh khong hop le.');
    }
    this.validateObjectId(userId, 'ID nguoi dung khong hop le.');

    const userObjectId = new Types.ObjectId(userId);
    if (!category) {
      const deletedCount =
        await this.customExamRepository.deleteManyByUserId(userObjectId);
      if (!deletedCount) {
        throw new NotFoundException('Khong tim thay de thi tuy chinh de xoa.');
      }

      return { deletedCount };
    }

    const deleted = await this.customExamRepository.deleteByUserIdAndCategory(
      userObjectId,
      category,
    );
    if (!deleted) {
      throw new NotFoundException('Không tìm thấy đề thi tùy chỉnh để xóa.');
    }

    return { id: deleted._id.toString() };
  }

  private async loadUserCustomExam(
    userId: string,
    category: ExamCategory,
  ): Promise<CustomExamDocument> {
    const customExam = await this.customExamRepository.findByUserIdAndCategory(
      new Types.ObjectId(userId),
      category,
    );
    if (!customExam) {
      throw new NotFoundException(
        'Không tìm thấy đề thi tùy chỉnh. Vui lòng tạo đề trước khi nộp.',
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
        'Danh mục nộp bài không khớp với đề thi tùy chỉnh đã tạo.',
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
        'Danh sách câu hỏi nộp bài không khớp với đề thi tùy chỉnh đã tạo.',
      );
    }
  }

  private async generateQuestions(
    category: ExamCategory,
    language?: QuestionLanguage,
  ): Promise<Types.ObjectId[]> {
    const rules =
      category === ExamCategory.CO_SO
        ? this.getCoSoRules()
        : this.getChuyenMonRules();
    const selected: Types.ObjectId[] = [];

    for (const rule of rules) {
      const questions = rule.mandatoryPerTopic
        ? await this.pickMandatoryByTopic(
            category,
            rule.topicNumbers,
            selected,
            language,
          )
        : await this.pickRandomByTopics(
            category,
            rule.topicNumbers,
            rule.count,
            selected,
            language,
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
    language?: QuestionLanguage,
  ): Promise<Types.ObjectId[]> {
    const selected: Types.ObjectId[] = [];

    for (const topicNumber of topicNumbers) {
      const questions = await this.pickRandomByTopics(
        category,
        [topicNumber],
        1,
        [...excludeIds, ...selected],
        language,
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
    language?: QuestionLanguage,
  ): Promise<Types.ObjectId[]> {
    const excludedObjectIds = excludeIds.map((id) => new Types.ObjectId(id));
    const questionIds =
      await this.customExamRepository.pickRandomActiveQuestionIdsByTopics(
        category,
        topicNumbers,
        count,
        excludedObjectIds,
        language,
      );

    if (questionIds.length < count) {
      throw new BadRequestException(
        `Không đủ câu hỏi cho CĐ${topicNumbers.join(', CĐ')}. Cần ${count}, hiện có ${questionIds.length}.`,
      );
    }

    return questionIds;
  }

  private async loadQuestionsInOrder(questionIds: Types.ObjectId[]) {
    const questions =
      await this.customExamRepository.findQuestionsByIds(questionIds);
    const questionById = new Map(
      questions.map((question) => [question._id.toString(), question]),
    );

    return questionIds.map((questionId) => {
      const question = questionById.get(questionId.toString());
      if (!question) {
        throw new BadRequestException(
          'Không tìm thấy câu hỏi trong đề tùy chỉnh.',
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
      throw new BadRequestException('Danh sách câu hỏi không được để trống.');
    }
    if (
      questionOrder.some((questionId) => !Types.ObjectId.isValid(questionId))
    ) {
      throw new BadRequestException('Danh sách câu hỏi chứa ID không hợp lệ.');
    }

    const uniqueIds = new Set(questionOrder);
    if (uniqueIds.size !== questionOrder.length) {
      throw new BadRequestException(
        'Đề thi tùy chỉnh không được chứa câu hỏi trùng lặp.',
      );
    }

    const questionObjectIds = questionOrder.map((id) => new Types.ObjectId(id));
    const questions =
      await this.customExamRepository.findActiveQuestionTopicsByIds(
        category,
        questionObjectIds,
      );

    if (questions.length !== questionOrder.length) {
      throw new BadRequestException(
        'Đề thi tùy chỉnh chỉ được nộp với câu hỏi active đúng danh mục.',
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
      throw new BadRequestException('Đề Cơ Sở phải có 40 câu hỏi.');
    }

    const topicCounts = this.countTopics(questions);
    for (const topicNumber of this.range(1, 12)) {
      if (!topicCounts.get(topicNumber)) {
        throw new BadRequestException(
          `Đề Cơ Sở phải có ít nhất 1 câu ở CĐ${topicNumber}.`,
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
      throw new BadRequestException('Đề Cơ Sở chỉ được chứa câu hỏi CĐ1-CĐ12.');
    }
  }

  private validateChuyenMonComposition(questions: QuestionTopic[]) {
    if (questions.length !== 40) {
      throw new BadRequestException('Đề Chuyên Môn phải có 40 câu hỏi.');
    }

    const topicCounts = this.countTopics(questions);
    if (topicCounts.get(13) !== 20 || topicCounts.get(14) !== 20) {
      throw new BadRequestException(
        'Đề Chuyên Môn phải có 20 câu CĐ13 và 20 câu CĐ14.',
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
      ? 'Đề thi tùy chỉnh Cơ Sở'
      : 'Đề thi tùy chỉnh Chuyên Môn';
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

  private normalizeLanguage(language?: string): QuestionLanguage | undefined {
    const normalized = String(language || '')
      .trim()
      .toLowerCase();
    return SUPPORTED_QUESTION_LANGUAGES.includes(normalized as QuestionLanguage)
      ? (normalized as QuestionLanguage)
      : undefined;
  }

  private validateObjectId(id: string, message: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(message);
    }
  }
}

