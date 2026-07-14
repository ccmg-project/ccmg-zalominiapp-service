import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import {
  BookmarkRepository,
  PaginatedBookmarks,
} from '../repositories/bookmark.repository';
import { Types } from 'mongoose';
import { QuestionService } from 'src/modules/questions/public-api';

@Injectable()
export class BookmarksService {
  constructor(
    private readonly bookmarkRepository: BookmarkRepository,
    private readonly questionService: QuestionService,
  ) {}

  async bookmarkQuestionBulk(
    userId: string,
    questionIds: string[],
  ): Promise<void> {
    const validIds = questionIds.filter((id) => Types.ObjectId.isValid(id));
    if (validIds.length === 0) {
      throw new BadRequestException('Không có ID câu hỏi nào hợp lệ');
    }

    // Lọc những questionIds thực sự tồn tại
    const existQuestionPromises = validIds.map(async (qId) => {
      try {
        const question = await this.questionService.findOne(qId);
        return question ? qId : null;
      } catch {
        return null;
      }
    });

    const existingIds = (await Promise.all(existQuestionPromises)).filter(
      (id): id is string => !!id,
    );

    if (existingIds.length === 0) {
      throw new BadRequestException(
        'Không có câu hỏi nào tồn tại thực tế để bookmark',
      );
    }

    await this.bookmarkRepository.bookmarkBulk(userId, existingIds);
  }

  async unbookmarkQuestionBulk(
    userId: string,
    questionIds: string[],
  ): Promise<void> {
    const validIds = questionIds.filter((id) => Types.ObjectId.isValid(id));
    if (validIds.length === 0) {
      throw new BadRequestException('Không có ID câu hỏi nào hợp lệ');
    }
    await this.bookmarkRepository.unmarkBulk(userId, validIds);
  }

  async clearMyBookmarks(userId: string): Promise<void> {
    await this.bookmarkRepository.clearAll(userId);
  }

  async getBookmarkedQuestions(
    userId: string,
    page: number,
    limit: number,
  ): Promise<PaginatedBookmarks> {
    return this.bookmarkRepository.getBookmarked(userId, page, limit);
  }
}
