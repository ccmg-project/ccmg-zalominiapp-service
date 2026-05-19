import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BookmarkRepository,
  PaginatedBookmarks,
} from '../repositories/bookmark.repository';
import { Types } from 'mongoose';
import { QuestionService } from '../../question/services/question.service';

@Injectable()
export class BookmarksService {
  constructor(
    private readonly bookmarkRepository: BookmarkRepository,
    private readonly questionService: QuestionService,
  ) {}

  async bookmarkQuestion(userId: string, questionId: string): Promise<void> {
    if (!Types.ObjectId.isValid(questionId)) {
      throw new NotFoundException(
        `Question with ID ${questionId} not found (Invalid ID)`,
      );
    }
    const question = await this.questionService.findOne(questionId);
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
