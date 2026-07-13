import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Course, CourseSchema } from './schemas/course.schema';
import { ExamRepositoryModule } from 'src/modules/exams/public-api';
import { QuestionModule } from 'src/modules/questions/public-api';
import { CourseRepository } from './repositories/course.repository';
import { CourseService } from './services/course.service';
import { CourseController } from './courses.controller';

// import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    //AuthModule,
    MongooseModule.forFeature([
      { name: Course.name, schema: CourseSchema },
    ]),
    ExamRepositoryModule,
    QuestionModule,
  ],
  controllers: [CourseController],
  providers: [CourseService, CourseRepository],
  exports: [CourseService, CourseRepository],
})
export class CoursesModule {}
