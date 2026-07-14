import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CourseBuilderController } from './course-builder.controller';
import { CourseBuilderService } from './course-builder.service';
import {
  CourseBuilder,
  CourseBuilderSchema,
} from './schemas/course-builder.schema';
import { StorageModule } from '../../common/storage/storage.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CourseBuilder.name, schema: CourseBuilderSchema },
    ]),
    StorageModule,
  ],
  controllers: [CourseBuilderController],
  providers: [CourseBuilderService],
  exports: [CourseBuilderService],
})
export class CourseBuilderModule {}
