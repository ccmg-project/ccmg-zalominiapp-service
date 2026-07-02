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
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Gender } from '../../../users/schemas/user.schema';

export class RegisterRequestDto {
  @ApiProperty({
    example: 'newuser@example.com',
    description: 'Email đăng ký',
  })
  @IsEmail({}, { message: 'Email không hợp lệ' })
  email: string;

  @ApiProperty({
    example: 'strongPassword123',
    description: 'Mật khẩu (tối thiểu 6 ký tự)',
  })
  @IsString()
  @MinLength(6, { message: 'Mật khẩu tối thiểu 6 ký tự' })
  password: string;

  @ApiProperty({
    example: 'Nguyen Van A',
    description: 'Họ và tên',
  })
  @IsString()
  name: string;

  @ApiPropertyOptional({
    example: '0987654321',
    description: 'Số điện thoại (định dạng Việt Nam)',
  })
  @IsOptional()
  @Matches(/^(\+84|0)[0-9]{9}$/, { message: 'Số điện thoại không hợp lệ' })
  phoneNumber?: string;

  @ApiPropertyOptional({
    enum: Gender,
    example: Gender.MALE,
    description: 'Giới tính',
  })
  @IsOptional()
  @IsEnum(Gender, { message: 'Gender phải là: male, female, other' })
  gender?: Gender;

  @ApiPropertyOptional({
    example: '1995-01-01',
    description: 'Ngày sinh (ISO string)',
  })
  @IsOptional()
  @IsDateString({}, { message: 'Ngày sinh không đúng định dạng ISO' })
  bod?: string;
}
