import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { QuestionRepository } from './repositories/question.repository';
import { BookmarkRepository } from './repositories/bookmark.repository';
import { Question, QuestionSchema } from './schemas/question.schema';
import { Bookmark, BookmarkSchema } from './schemas/bookmark.schema';
import { QuestionController } from './question.controller';
import { QuestionService } from './services/question.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Question.name, schema: QuestionSchema },
      { name: Bookmark.name, schema: BookmarkSchema },
    ]),
    JwtModule.register({}),
    ConfigModule,
  ],
  controllers: [QuestionController],
  providers: [QuestionRepository, BookmarkRepository, QuestionService],
  exports: [QuestionRepository, QuestionService],
})
export class QuestionModule {}
