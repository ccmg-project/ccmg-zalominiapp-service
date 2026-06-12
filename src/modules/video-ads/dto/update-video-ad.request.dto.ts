import { PartialType } from '@nestjs/swagger';
import { CreateVideoAdRequestDto } from './create-video-ad.request.dto';

export class UpdateVideoAdRequestDto extends PartialType(
  CreateVideoAdRequestDto,
) {}
