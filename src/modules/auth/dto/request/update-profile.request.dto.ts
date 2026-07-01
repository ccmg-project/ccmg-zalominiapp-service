// src/users/dto/update-profile.dto.ts
import {
  IsString,
  IsOptional,
  IsEnum,
  IsDateString,
  Matches,
} from 'class-validator';
import { Gender } from '../../../users/schemas/user.schema';

export class UpdateProfileRequestDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @Matches(/^(\+84|0)[0-9]{9}$/, { message: 'Số điện thoại không hợp lệ' })
  phoneNumber?: string;

  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  @IsOptional()
  @IsDateString()
  bod?: string;

  @IsOptional()
  @IsString()
  avatar?: string;
}
