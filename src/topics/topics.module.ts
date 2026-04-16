import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Topic, TopicSchema } from './schemas/topic.schema';
import { TopicRepository } from './repositories/topic.repository';
import { TopicService } from './services/topic.service';
import { TopicController } from './topics.controller';
import { CoursesModule } from '../courses/courses.module';
// import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Topic.name, schema: TopicSchema }]),
    CoursesModule,
    // AuthModule,
  ],
  controllers: [TopicController],
  providers: [TopicService, TopicRepository],
  exports: [TopicRepository],
})
export class TopicsModule {}
