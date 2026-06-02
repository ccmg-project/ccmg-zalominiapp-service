import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ExamCategory, ExamStatus } from '../../exams/schemas/exam.schema';
import {
  Question,
  QuestionDocument,
  QuestionStatus,
} from '../../question/schemas/question.schema';
import { CreateCustomExamDto } from '../dto/create-custom-exam.dto';
import { UpdateCustomExamDto } from '../dto/update-custom-exam.dto';
import { CustomExamRepository } from '../repositories/custom-exam.repository';
import { CustomExam } from '../schemas/custom-exam.schema';

interface TopicRule {
  topicNumbers: number[];
  count: number;
  mandatoryPerTopic?: boolean;
}

const DEFAULT_TIME_BY_CATEGORY: Record<ExamCategory, number> = {
  [ExamCategory.CO_SO]: 40,
  [ExamCategory.CHUYEN_MON]: 40,
};

@Injectable()
export class CustomExamService {
  constructor(
    private readonly customExamRepository: CustomExamRepository,
    @InjectModel(Question.name) private questionModel: Model<QuestionDocument>,
  ) {}

  async create(userId: string, dto: CreateCustomExamDto): Promise<CustomExam> {
    this.validateObjectId(userId, 'ID người dùng không hợp lệ');

    const questions = await this.generateQuestions(dto.category);
    const exam = await this.customExamRepository.create({
      name: dto.name,
      category: dto.category,
      time: dto.time ?? DEFAULT_TIME_BY_CATEGORY[dto.category],
      status: ExamStatus.ACTIVE,
      userId: new Types.ObjectId(userId),
      questions: questions.map((questionId, index) => ({
        order: index + 1,
        questionId,
      })),
    });

    return exam;
  }

  async findMine(userId: string): Promise<CustomExam[]> {
    this.validateObjectId(userId, 'ID người dùng không hợp lệ');
    return this.customExamRepository.findMine(userId);
  }

  async findOne(userId: string, examId: string): Promise<CustomExam> {
    this.validateObjectId(userId, 'ID người dùng không hợp lệ');
    this.validateObjectId(examId, 'ID đề thi không hợp lệ');

    const exam = await this.customExamRepository.findMineById(userId, examId);
    if (!exam) {
      throw new NotFoundException('Không tìm thấy đề thi tùy chỉnh');
    }

    return exam;
  }

  async update(
    userId: string,
    examId: string,
    dto: UpdateCustomExamDto,
  ): Promise<CustomExam> {
    this.validateObjectId(userId, 'ID người dùng không hợp lệ');
    this.validateObjectId(examId, 'ID đề thi không hợp lệ');

    const updated = await this.customExamRepository.updateMine(
      userId,
      examId,
      dto,
    );
    if (!updated) {
      throw new NotFoundException('Không tìm thấy đề thi tùy chỉnh');
    }

    return updated;
  }

  async remove(userId: string, examId: string): Promise<void> {
    this.validateObjectId(userId, 'ID người dùng không hợp lệ');
    this.validateObjectId(examId, 'ID đề thi không hợp lệ');

    const deleted = await this.customExamRepository.deleteMine(userId, examId);
    if (!deleted) {
      throw new NotFoundException('Không tìm thấy đề thi tùy chỉnh');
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
        `Không đủ câu hỏi cho CĐ${topicNumbers.join(', CĐ')}. Cần ${count}, hiện có ${questions.length}.`,
      );
    }

    return questions.map((question) => question._id);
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
