import { Injectable, NotFoundException } from '@nestjs/common';
import { QuestionRepository } from '../repositories/question.repository';
import {
  BookmarkRepository,
  PaginatedBookmarks,
} from '../repositories/bookmark.repository';
import { CreateQuestionDto } from '../dto/create-question.dto';
import { UpdateQuestionDto } from '../dto/update-question.dto';
import { ExamCategory } from '../../exams/schemas/exam.schema';
import { Types } from 'mongoose';

@Injectable()
export class QuestionService {
  constructor(
    private readonly questionRepository: QuestionRepository,
    private readonly bookmarkRepository: BookmarkRepository,
  ) {}

  async create(createQuestionDto: CreateQuestionDto) {
    return this.questionRepository.create(createQuestionDto);
  }

  async findAll() {
    return this.questionRepository.findAll();
  }

  async findOne(id: string) {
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

  async findByCategory(category: ExamCategory) {
    return this.questionRepository.findByCategory(category);
  }

  async update(id: string, updateQuestionDto: UpdateQuestionDto) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException(
        `Question with ID ${id} not found (Invalid ID)`,
      );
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

  async remove(id: string) {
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
