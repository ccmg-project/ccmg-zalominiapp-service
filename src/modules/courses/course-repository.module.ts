import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ExamRepositoryModule } from 'src/modules/exams/public-api';
import { QuestionRepositoryModule } from 'src/modules/questions/public-api';
import { CourseRepository } from './repositories/course.repository';
import { Course, CourseSchema } from './schemas/course.schema';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Course.name, schema: CourseSchema }]),
    ExamRepositoryModule,
    QuestionRepositoryModule,
  ],
  providers: [CourseRepository],
  exports: [CourseRepository],
})
export class CourseRepositoryModule {}
