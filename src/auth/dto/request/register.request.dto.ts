// src/auth/dto/register.dto.ts
import {
  IsEmail,
  IsString,
  IsEnum,
  IsDateString,
  MinLength,
  IsOptional,
  Matches,
} from 'class-validator';
import { Gender } from '../../../user/schemas/user.schema';

export class RegisterRequestDto {
  @IsEmail({}, { message: 'Email không hợp lệ' })
  email: string;

  @IsString()
  @MinLength(6, { message: 'Mật khẩu tối thiểu 6 ký tự' })
  password: string;

  @IsString()
  name: string;

  @IsOptional()
  @Matches(/^(\+84|0)[0-9]{9}$/, { message: 'Số điện thoại không hợp lệ' })
  phoneNumber?: string;

  @IsOptional()
  @IsEnum(Gender, { message: 'Gender phải là: male, female, other' })
  gender?: Gender;

  @IsOptional()
  @IsDateString({}, { message: 'Ngày sinh không đúng định dạng ISO' })
  bod?: string;
}
