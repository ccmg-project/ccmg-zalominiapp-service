import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ApprovalModule } from '../approval/approval.module';
import { TopicsModule } from '../topics/topics.module';
import { Lesson, LessonSchema } from './schemas/lesson.schema';
import { LessonRepository } from './repositories/lesson.repository';
import { LessonService } from './services/lesson.service';
import { LessonController } from './lessons.controller';

@Module({
  imports: [
    ApprovalModule,
    MongooseModule.forFeature([{ name: Lesson.name, schema: LessonSchema }]),
    TopicsModule,
  ],
  controllers: [LessonController],
  providers: [LessonService, LessonRepository],
})
export class LessonsModule {}
