import { PartialType } from '@nestjs/swagger';
import { CreateTtsAbbreviationRequestDto } from './create-tts-abbreviation.request.dto';

export class UpdateTtsAbbreviationRequestDto extends PartialType(
  CreateTtsAbbreviationRequestDto,
) {}
