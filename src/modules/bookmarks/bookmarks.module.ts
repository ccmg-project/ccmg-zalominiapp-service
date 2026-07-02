import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BookmarksService } from './services/bookmarks.service';
import { BookmarksController } from './bookmarks.controller';
import { Bookmark, BookmarkSchema } from './schemas/bookmark.schema';
import { BookmarkRepository } from './repositories/bookmark.repository';
import { QuestionModule } from '../questions/question.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Bookmark.name, schema: BookmarkSchema },
    ]),
    QuestionModule,
    AuthModule,
  ],
  controllers: [BookmarksController],
  providers: [BookmarksService, BookmarkRepository],
  exports: [BookmarksService, BookmarkRepository],
})
export class BookmarksModule {}
