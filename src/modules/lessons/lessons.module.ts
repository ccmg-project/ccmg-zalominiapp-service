import { forwardRef, Module } from '@nestjs/common';
import { ApprovalModule } from 'src/modules/approval/public-api';
import { TopicsModule } from 'src/modules/topics/public-api';
import { LessonRepositoryModule } from './lesson-repository.module';
import { LessonService } from './services/lesson.service';
import { LessonController } from './lessons.controller';

@Module({
  imports: [
    forwardRef(() => ApprovalModule),
    LessonRepositoryModule,
    forwardRef(() => TopicsModule),
  ],
  controllers: [LessonController],
  providers: [LessonService],
})
export class LessonsModule {}
