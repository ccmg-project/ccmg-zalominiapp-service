import { Module } from '@nestjs/common';
import { CourseRepositoryModule } from './course-repository.module';
import { CourseService } from './services/course.service';
import { CourseController } from './courses.controller';

@Module({
  imports: [CourseRepositoryModule],
  controllers: [CourseController],
  providers: [CourseService],
  exports: [CourseService, CourseRepositoryModule],
})
export class CoursesModule {}
