import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Topic, TopicSchema } from './schemas/topic.schema';
import { TopicRepository } from './repositories/topic.repository';
import { TopicService } from './services/topic.service';
import { TopicController } from './topics.controller';
import { Lesson, LessonSchema } from '../lessons/schemas/lesson.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Topic.name, schema: TopicSchema },
      { name: Lesson.name, schema: LessonSchema },
    ]),
  ],
  controllers: [TopicController],
  providers: [TopicService, TopicRepository],
  exports: [TopicRepository],
})
export class TopicsModule {}
