import { PartialType } from '@nestjs/swagger';
import { CreateQuestionDto } from './create-question.request.dto';

export class UpdateQuestionDto extends PartialType(CreateQuestionDto) {}
