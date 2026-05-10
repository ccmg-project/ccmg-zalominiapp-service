import { PartialType } from '@nestjs/swagger';
import { CreateFlashcardRequestDto } from './create-flashcard.request.dto';

export class UpdateFlashcardRequestDto extends PartialType(
  CreateFlashcardRequestDto,
) {}
