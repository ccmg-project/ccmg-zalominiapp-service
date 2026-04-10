import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Course, CourseSchema } from './schemas/course.schema';
import { Exam, ExamSchema } from '../exams/schemas/exam.schema';
import { Question, QuestionSchema } from '../question/schemas/question.schema';
import { CourseRepository } from './repositories/course.repository';
import { CourseService } from './services/course.service';
import { CourseController } from './courses.controller';

import { AuthModule } from '../auth/auth.module';

import { PermissionsGuard } from '../auth/guards/permissions.guard';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([
      { name: Course.name, schema: CourseSchema },
      { name: Exam.name, schema: ExamSchema },
      { name: Question.name, schema: QuestionSchema },
    ]),
  ],
  controllers: [CourseController],
  providers: [CourseService, CourseRepository, PermissionsGuard],
  exports: [CourseRepository],
})
export class CoursesModule {}
