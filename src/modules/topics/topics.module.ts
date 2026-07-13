import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ApprovalModule } from 'src/modules/approval/public-api';
import { LessonRepositoryModule } from 'src/modules/lessons/public-api';
import { Topic, TopicSchema } from './schemas/topic.schema';
import { TopicRepository } from './repositories/topic.repository';
import { TopicService } from './services/topic.service';
import { TopicController } from './topics.controller';

@Module({
  imports: [
    forwardRef(() => ApprovalModule),
    forwardRef(() => LessonRepositoryModule),
    MongooseModule.forFeature([{ name: Topic.name, schema: TopicSchema }]),
  ],
  controllers: [TopicController],
  providers: [TopicService, TopicRepository],
  exports: [TopicRepository],
})
export class TopicsModule {}
