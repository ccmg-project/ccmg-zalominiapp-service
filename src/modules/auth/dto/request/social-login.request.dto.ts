// src/auth/dto/request/social-login.request.dto.ts
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export enum SocialProvider {
  GOOGLE = 'google',
  FACEBOOK = 'facebook',
  APPLE = 'apple',
}

export class SocialLoginRequestDto {
  @ApiProperty({
    enum: SocialProvider,
    example: 'apple',
    description: 'Nhà cung cấp social login',
  })
  @IsEnum(SocialProvider)
  provider: SocialProvider;

  @ApiProperty({
    example: 'eyJhbGciOiJSUzI1NiIs...',
    description: `
Token từ social provider:

- Google: idToken
- Facebook: accessToken
- Apple: identityToken
`,
  })
  @IsString()
  @IsNotEmpty()
  token: string;

  @ApiProperty({
    required: false,
    example: 'Le Quoc Trung',
    description: `
Chỉ dùng cho Apple Sign In.

Apple chỉ trả full name duy nhất ở lần đăng nhập đầu tiên,
nên Flutter FE phải gửi thêm field này khi có:

credential.givenName + credential.familyName

Ví dụ:
"Le Quoc Trung"

Nếu không gửi ở lần đầu, backend sẽ không thể lấy lại tên user.
`,
  })
  @IsString()
  @IsOptional()
  name?: string;
}
