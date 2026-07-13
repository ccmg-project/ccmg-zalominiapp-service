import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BookmarksService } from './services/bookmarks.service';
import { BookmarksController } from './bookmarks.controller';
import { Bookmark, BookmarkSchema } from './schemas/bookmark.schema';
import { BookmarkRepository } from './repositories/bookmark.repository';
import { QuestionModule } from 'src/modules/questions/public-api';
import { AuthModule } from 'src/modules/auth/public-api';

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
