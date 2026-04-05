import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Lesson, LessonSchema } from './schemas/lesson.schema';
import { LessonRepository } from './repositories/lesson.repository';
import { LessonService } from './services/lesson.service';
import { LessonController } from './lessons.controller';
import { CoursesModule } from '../courses/courses.module';
import { TopicsModule } from '../topics/topics.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Lesson.name, schema: LessonSchema }]),
    CoursesModule,
    TopicsModule,
  ],
  controllers: [LessonController],
  providers: [LessonService, LessonRepository],
})
export class LessonsModule {}
