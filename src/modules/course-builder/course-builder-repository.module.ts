import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CourseBuilderRepository } from './course-builder.repository';
import {
  CourseBuilder,
  CourseBuilderSchema,
} from './schemas/course-builder.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CourseBuilder.name, schema: CourseBuilderSchema },
    ]),
  ],
  providers: [CourseBuilderRepository],
  exports: [CourseBuilderRepository],
})
export class CourseBuilderRepositoryModule {}
