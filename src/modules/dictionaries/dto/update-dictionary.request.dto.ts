import { PartialType } from '@nestjs/swagger';
import { CreateDictionaryRequestDto } from './create-dictionary.request.dto';

export class UpdateDictionaryRequestDto extends PartialType(
  CreateDictionaryRequestDto,
) {}
