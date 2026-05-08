import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { QuestionRepository } from '../repositories/question.repository';
import {
  BookmarkRepository,
  PaginatedBookmarks,
} from '../repositories/bookmark.repository';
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

@Injectable()
export class QuestionService {
  constructor(
    private readonly questionRepository: QuestionRepository,
    private readonly bookmarkRepository: BookmarkRepository,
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

  async create(createQuestionDto: CreateQuestionDto): Promise<QuestionDocument> {
    this.validateOptions(createQuestionDto.options);
    return this.questionRepository.create(createQuestionDto);
  }

  async findAll(
    category?: ExamCategory,
    status?: string,
    page: number = 1,
    limit: number = 10,
  ): Promise<{ data: QuestionDocument[]; meta: PaginationMeta }> {
    const { data, total } = await this.questionRepository.findAll(
      category,
      status,
      page,
      limit,
    );

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string): Promise<QuestionDocument> {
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

  async findByCategory(category: ExamCategory): Promise<QuestionDocument[]> {
    return this.questionRepository.findByCategory(category);
  }

  async update(
    id: string,
    updateQuestionDto: UpdateQuestionDto,
  ): Promise<QuestionDocument> {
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
    return updatedQuestion;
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

  // ── Bookmark methods ──────────────────────────────────────────────────────

  async bookmarkQuestion(userId: string, questionId: string): Promise<void> {
    if (!Types.ObjectId.isValid(questionId)) {
      throw new NotFoundException(
        `Question with ID ${questionId} not found (Invalid ID)`,
      );
    }
    const question = await this.questionRepository.findById(questionId);
    if (!question) {
      throw new NotFoundException(`Question with ID ${questionId} not found`);
    }
    await this.bookmarkRepository.bookmark(userId, questionId);
  }

  async unbookmarkQuestion(userId: string, questionId: string): Promise<void> {
    if (!Types.ObjectId.isValid(questionId)) {
      throw new NotFoundException(
        `Question with ID ${questionId} not found (Invalid ID)`,
      );
    }
    await this.bookmarkRepository.unmark(userId, questionId);
  }

  async getBookmarkedQuestions(
    userId: string,
    page: number,
    limit: number,
  ): Promise<PaginatedBookmarks> {
    return this.bookmarkRepository.getBookmarked(userId, page, limit);
  }
}
