// src/auth/dto/login.dto.ts
import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MinLength } from 'class-validator';

export class LoginRequestDto {
  @ApiProperty({
    example: 'hien02@gmail.com',
    description: 'Email của người dùng',
  })
  @IsEmail({}, { message: 'Email không hợp lệ' })
  email: string;

  @ApiProperty({
    example: '12345678',
    description: 'Mật khẩu người dùng (tối thiểu 6 ký tự)',
  })
  @IsString()
  @MinLength(6)
  password: string;
}
