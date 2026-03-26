import { CoursesService } from './services/course.service';
/*
https://docs.nestjs.com/modules
*/

import { Module } from '@nestjs/common';

@Module({
  imports: [],
  controllers: [],
  providers: [CoursesService],
})
export class CoursesModule {}
