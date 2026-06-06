import { PartialType } from '@nestjs/swagger';
import { CreateTopicRequestDto } from './create-topic.request.dto';

export class UpdateTopicRequestDto extends PartialType(CreateTopicRequestDto) {}
