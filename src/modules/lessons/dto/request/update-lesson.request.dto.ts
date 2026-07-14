import { PartialType } from '@nestjs/swagger';
import { CreateLessonRequestDto } from './create-lesson.request.dto';

export class UpdateLessonRequestDto extends PartialType(
  CreateLessonRequestDto,
) {}
