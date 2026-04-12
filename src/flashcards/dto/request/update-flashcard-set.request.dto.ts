import { PartialType } from '@nestjs/swagger';
import { CreateFlashcardSetRequestDto } from './create-flashcard-set.request.dto';

export class UpdateFlashcardSetRequestDto extends PartialType(
  CreateFlashcardSetRequestDto,
) {}
