import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class AdminLoginRequestDto {
  @ApiProperty({
    example: 'admin',
    description: 'Tên đăng nhập hoặc email của tài khoản quản trị',
  })
  @IsString()
  @MinLength(3, { message: 'Tên đăng nhập phải có ít nhất 3 ký tự' })
  @MaxLength(120, { message: 'Tên đăng nhập không được vượt quá 120 ký tự' })
  username: string;

  @ApiProperty({
    example: 'Admin@123',
    description: 'Mật khẩu tài khoản quản trị',
  })
  @IsString()
  @MinLength(6, { message: 'Mật khẩu phải có ít nhất 6 ký tự' })
  @MaxLength(120, { message: 'Mật khẩu không được vượt quá 120 ký tự' })
  password: string;
}
