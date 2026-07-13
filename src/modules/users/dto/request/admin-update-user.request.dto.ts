import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  AuthProvider,
  Gender,
  UserStatus,
} from '../../interfaces/user.enums';

export class AdminUpdateUserRequestDto {
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Tên phải có ít nhất 2 ký tự' })
  @MaxLength(120, { message: 'Tên không được vượt quá 120 ký tự' })
  name?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(3, { message: 'Tên đăng nhập phải có ít nhất 3 ký tự' })
  @MaxLength(120, { message: 'Tên đăng nhập không được vượt quá 120 ký tự' })
  username?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'Tên hiển thị không được vượt quá 120 ký tự' })
  displayName?: string | null;

  @IsOptional()
  @IsEmail({}, { message: 'Email không hợp lệ' })
  email?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(6, { message: 'Mật khẩu phải có ít nhất 6 ký tự' })
  @MaxLength(255, { message: 'Mật khẩu không được vượt quá 255 ký tự' })
  password?: string | null;

  @IsOptional()
  @IsString()
  phoneNumber?: string | null;

  @IsOptional()
  @IsEnum(Gender, { message: 'Giới tính không hợp lệ' })
  gender?: Gender | null;

  @IsOptional()
  @IsDateString({}, { message: 'Ngày sinh không đúng định dạng ISO' })
  bod?: string | null;

  @IsOptional()
  @IsString()
  avatar?: string | null;

  @IsOptional()
  @IsEnum(AuthProvider, { message: 'Provider không hợp lệ' })
  provider?: AuthProvider | null;

  @IsOptional()
  @IsString()
  zaloId?: string | null;

  @IsOptional()
  @IsString()
  googleId?: string | null;

  @IsOptional()
  @IsString()
  facebookId?: string | null;

  @IsOptional()
  @IsString()
  appleId?: string | null;

  @IsOptional()
  @IsEnum(UserStatus, { message: 'Trạng thái không hợp lệ' })
  status?: UserStatus | null;
}
