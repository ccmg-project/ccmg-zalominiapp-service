import {
  Inject,
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { QuestionRepository } from '../repositories/question.repository';
import {
  type IStorageService,
  STORAGE_SERVICE,
} from '../../common/storage/storage.interface';

import { ExamCategory } from '../../exams/schemas/exam.schema';
import { Types } from 'mongoose';
import { QuestionDocument } from '../schemas/question.schema';
import { CreateQuestionDto } from '../dto/request/create-question.request.dto';
import { UpdateQuestionDto } from '../dto/request/update-question.request.dto';

interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

type QuestionResponse = ReturnType<QuestionDocument['toObject']> & {
  audioKey?: string;
  audioPresignedUrl?: string;
};

@Injectable()
export class QuestionService {
  constructor(
    private readonly questionRepository: QuestionRepository,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
  ) {}

  private validateOptions(options: { isCorrect: boolean }[]) {
    if (!options || options.length === 0) {
      throw new BadRequestException('Câu hỏi phải có ít nhất một lựa chọn');
    }
    const correctOptions = options.filter((opt) => opt.isCorrect === true);
    if (correctOptions.length === 0) {
      throw new BadRequestException('Câu hỏi phải có ít nhất một đáp án đúng');
    }
    if (correctOptions.length > 1) {
      throw new BadRequestException('Câu hỏi chỉ được phép có một đáp án đúng');
    }
  }

  private async appendPresignedUrl(
    question: QuestionDocument | any,
  ): Promise<QuestionResponse> {
    const data = typeof question.toObject === 'function' ? question.toObject() : question;
    const result = { ...data };

    if (result.audioKey) {
      result.audioPresignedUrl = await this.storageService.generatePresignedUrl(
        result.audioKey,
      );
    }

    if (result.options && Array.isArray(result.options)) {
      result.options = await Promise.all(
        result.options.map(async (option: any) => {
          if (option.audioKey) {
            return {
              ...option,
              audioPresignedUrl: await this.storageService.generatePresignedUrl(
                option.audioKey,
              ),
            };
          }
          return option;
        }),
      );
    }

    return result;
  }

  private async appendPresignedUrls(
    questions: (QuestionDocument | any)[],
  ): Promise<QuestionResponse[]> {
    return Promise.all(
      questions.map((question) => this.appendPresignedUrl(question)),
    );
  }

  private async getQuestionOrThrow(id: string): Promise<QuestionDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException(
        `Question with ID ${id} not found (Invalid ID)`,
      );
    }
    const question = await this.questionRepository.findById(id);
    if (!question) {
      throw new NotFoundException(`Question with ID ${id} not found`);
    }
    return question;
  }

  async create(
    createQuestionDto: CreateQuestionDto,
  ): Promise<QuestionResponse> {
    this.validateOptions(createQuestionDto.options);
    const question = await this.questionRepository.create(createQuestionDto);
    return this.appendPresignedUrl(question);
  }

  async findAll(
    category?: ExamCategory,
    status?: string,
    page: number = 1,
    limit: number = 10,
  ): Promise<{ data: QuestionResponse[]; meta: PaginationMeta }> {
    const { data, total } = await this.questionRepository.findAll(
      category,
      status,
      page,
      limit,
    );

    return {
      data: await this.appendPresignedUrls(data),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string): Promise<QuestionDocument> {
    return this.getQuestionOrThrow(id);
  }

  async findOneWithPresignedUrl(id: string): Promise<QuestionResponse> {
    const question = await this.getQuestionOrThrow(id);
    return this.appendPresignedUrl(question);
  }

  async findByCategory(category: ExamCategory): Promise<QuestionDocument[]> {
    return this.questionRepository.findByCategory(category);
  }

  async findRandomByTopicNumber(
    topicNumber: number,
    limit: number = 20,
  ): Promise<QuestionResponse[]> {
    const questions = await this.questionRepository.findRandomByTopicNumber(
      topicNumber,
      limit,
    );
    return this.appendPresignedUrls(questions);
  }

  async update(
    id: string,
    updateQuestionDto: UpdateQuestionDto,
  ): Promise<QuestionResponse> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException(
        `Question with ID ${id} not found (Invalid ID)`,
      );
    }

    if (updateQuestionDto.options) {
      this.validateOptions(updateQuestionDto.options);
    }

    const updatedQuestion = await this.questionRepository.update(
      id,
      updateQuestionDto,
    );
    if (!updatedQuestion) {
      throw new NotFoundException(`Question with ID ${id} not found`);
    }
    return this.appendPresignedUrl(updatedQuestion);
  }

  async remove(id: string): Promise<QuestionDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException(
        `Question with ID ${id} not found (Invalid ID)`,
      );
    }
    const deletedQuestion = await this.questionRepository.delete(id);
    if (!deletedQuestion) {
      throw new NotFoundException(`Question with ID ${id} not found`);
    }
    return deletedQuestion;
  }
}
