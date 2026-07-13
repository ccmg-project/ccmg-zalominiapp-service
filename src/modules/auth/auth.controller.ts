// src/auth/auth.controller.ts
import type { Request } from 'express';
import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  Req,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiBody,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiUnauthorizedResponse,
  ApiBadRequestResponse,
} from '@nestjs/swagger';

import { UserService } from 'src/modules/users/public-api';
import { RegisterRequestDto } from './dto/request/register.request.dto';
import { LoginRequestDto } from './dto/request/login.request.dto';
import { ZaloLoginRequestDto } from './dto/request/zalo-login.request.dto';
import { RefreshTokenRequestDto } from './dto/request/refresh-token.request.dto';
import { UpdateProfileRequestDto } from './dto/request/update-profile.request.dto';

import { IsPublic } from './decorators/is-public.decorator';
import { CurrentUser } from './decorators/current-user.decorator';

import { ApiResponse } from '../../common/response/api-response';
import { AuthService } from './services/auth.service';
import { SocialLoginRequestDto } from './dto/request/social-login.request.dto';
import { SocialAuthService } from './services/social-auth.service';
import { AuthRateLimit } from 'src/common/security/auth-rate-limit.decorator';
import { extractAccessTokenFromRequest } from 'src/common/security/auth-token-extractor.util';

@ApiTags('Auth')
@Controller('v1')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly userService: UserService,
    private readonly socialAuthService: SocialAuthService,
  ) {}

  // =====================================================
  // REGISTER
  // =====================================================

  @IsPublic()
  @AuthRateLimit()
  @Post('auth/register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Đăng ký tài khoản',
    description: 'Tạo tài khoản bằng email/password',
  })
  @ApiBody({ type: RegisterRequestDto })
  @ApiCreatedResponse({
    description: 'Đăng ký thành công',
    schema: {
      example: {
        statusCode: 201,
        success: true,
        data: {
          user: {
            id: '69e048b35193c88e99c1061d',
            email: 'chun12@ccmg.vn',
            name: 'Nguyễn Văn A',
            phoneNumber: '0901234567',
            gender: 'male',
            bod: '2000-01-15T00:00:00.000Z',
            provider: 'email',
            createdAt: '2026-04-16T02:25:55.873Z',
          },
          tokens: {
            accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
            refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
            expiresIn: 3600,
          },
        },
        message: 'Đăng ký thành công',
        timestamp: '2026-04-16T02:20:09.152Z',
        path: '/v1/auth/register',
      },
    },
  })
  async register(@Req() req: Request, @Body() dto: RegisterRequestDto) {
    const result = await this.authService.register(dto);
    return ApiResponse.success(
      result,
      'Đăng ký thành công',
      HttpStatus.CREATED,
      req.url,
    );
  }

  // =====================================================
  // LOGIN
  // =====================================================

  @IsPublic()
  @AuthRateLimit()
  @Post('auth/login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Đăng nhập',
    description: 'Đăng nhập bằng email/password',
  })
  @ApiBody({ type: LoginRequestDto })
  @ApiOkResponse({
    description: 'Đăng nhập thành công',
    schema: {
      example: {
        statusCode: 200,
        success: true,
        data: {
          user: {
            id: '69dd008b6c1ed5122bb2573d',
            email: 'nguyen.van.an@gmail.com',
            name: 'Nguyễn Văn An',
            phoneNumber: '0912345678',
            gender: 'male',
            bod: '2000-05-15T00:00:00.000Z',
            avatar:
              'https://ui-avatars.com/api/?name=Nguyen+Van+An&background=4A90E2&color=fff',
            provider: 'email',
            createdAt: '2026-04-13T14:41:15.214Z',
          },
          tokens: {
            accessToken: 'jwt-access-token',
            refreshToken: 'jwt-refresh-token',
            expiresIn: 3600,
          },
        },
        message: 'Đăng nhập thành công',
        timestamp: '2026-04-16T02:20:09.152Z',
        path: '/v1/auth/login',
      },
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Sai email hoặc mật khẩu',
  })
  async login(@Req() req: Request, @Body() dto: LoginRequestDto) {
    const result = await this.authService.login(dto);
    return ApiResponse.success(
      result,
      'Đăng nhập thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  // =====================================================
  // ZALO LOGIN
  // =====================================================

  @IsPublic()
  @AuthRateLimit()
  @Post('auth/zalo-login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Đăng nhập bằng Zalo',
  })
  @ApiBody({ type: ZaloLoginRequestDto })
  @ApiOkResponse({
    description: 'Đăng nhập Zalo thành công',
  })
  async zaloLogin(@Req() req: Request, @Body() dto: ZaloLoginRequestDto) {
    const result = await this.authService.zaloLogin(dto);
    return ApiResponse.success(
      result,
      'Đăng nhập Zalo thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  // =====================================================
  // REFRESH TOKEN
  // =====================================================

  @IsPublic()
  @AuthRateLimit()
  @Post('auth/refresh-token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Refresh access token',
  })
  @ApiBody({ type: RefreshTokenRequestDto })
  @ApiOkResponse({
    description: 'Token đã được làm mới',
  })
  async refreshToken(@Req() req: Request, @Body() dto: RefreshTokenRequestDto) {
    const tokens = await this.authService.refreshToken(dto);

    return ApiResponse.success(
      tokens,
      'Token đã được làm mới',
      HttpStatus.OK,
      req.url,
    );
  }

  // =====================================================
  // LOGOUT
  // =====================================================

  @Post('auth/logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Đăng xuất',
  })
  @ApiBody({ type: RefreshTokenRequestDto })
  @ApiOkResponse({
    description: 'Đăng xuất thành công',
    schema: {
      example: {
        statusCode: 200,
        success: true,
        data: null,
        message: 'Đăng xuất thành công',
        timestamp: '2026-04-16T02:29:41.569Z',
        path: '/v1/auth/logout',
      },
    },
  })
  async logout(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Body() dto: RefreshTokenRequestDto,
  ) {
    await this.authService.logout(
      userId,
      dto.refreshToken,
      extractAccessTokenFromRequest(req),
    );

    return ApiResponse.success(
      null,
      'Đăng xuất thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  // =====================================================
  // GET PROFILE
  // =====================================================

  @Get('auth/me')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Lấy thông tin cá nhân',
  })
  @ApiOkResponse({
    description: 'Lấy profile thành công',
    schema: {
      example: {
        statusCode: 200,
        success: true,
        data: {
          id: '69e048b35193c88e99c1061d',
          email: 'chun12@ccmg.vn',
          name: 'Nguyễn Văn A',
          phoneNumber: '0901234567',
          gender: 'male',
          bod: '2000-01-15T00:00:00.000Z',
          provider: 'email',
          createdAt: '2026-04-16T02:25:55.873Z',
        },
        message: 'OK',
        timestamp: '2026-04-16T02:30:55.699Z',
        path: '/v1/auth/me',
      },
    },
  })
  async getMe(@Req() req: Request, @CurrentUser('id') userId: string) {
    const profile = await this.userService.getProfile(userId);

    return ApiResponse.success(profile, 'OK', HttpStatus.OK, req.url);
  }

  // =====================================================
  // UPDATE PROFILE
  // =====================================================

  @Patch('users/me')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Cập nhật hồ sơ cá nhân',
  })
  @ApiBody({ type: UpdateProfileRequestDto })
  @ApiOkResponse({
    description: 'Cập nhật thành công',
    schema: {
      example: {
        statusCode: 200,
        success: true,
        data: {
          id: '69e048b35193c88e99c1061d',
          email: 'chun12@ccmg.vn',
          name: 'chun (updated)',
          phoneNumber: '0909999888',
          gender: 'male',
          bod: '1995-06-20T00:00:00.000Z',
          provider: 'email',
          createdAt: '2026-04-16T02:25:55.873Z',
        },
        message: 'Cập nhật thành công',
        timestamp: '2026-04-16T02:31:42.955Z',
        path: '/v1/users/me',
      },
    },
  })
  async updateMe(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateProfileRequestDto,
  ) {
    const updated = await this.userService.updateProfile(userId, dto);

    return ApiResponse.success(
      updated,
      'Cập nhật thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @IsPublic()
  @AuthRateLimit()
  @Post('auth/social-login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Đăng nhập bằng Google, Facebook hoặc Apple',
    description: `
Social login endpoint hỗ trợ:
- google
- facebook
- apple

### Apple Sign In lưu ý đặc biệt
Apple chỉ trả **full name** duy nhất ở lần đăng nhập đầu tiên.

Với provider = "apple":
- FE bắt buộc gửi \`name\` ở lần login đầu tiên nếu nhận được từ Apple
- Các lần sau có thể không cần gửi \`name\`
- Backend dùng \`token\` (Apple identityToken) để verify và lấy:
  - apple user id (sub)
  - email (nếu Apple cung cấp)

Nếu FE không gửi \`name\` ở lần đầu, backend sẽ không thể lấy lại tên user sau này.
`,
  })
  @ApiBody({ type: SocialLoginRequestDto })
  @ApiOkResponse({ description: 'Đăng nhập thành công' })
  async socialLogin(@Req() req: Request, @Body() dto: SocialLoginRequestDto) {
    const result = await this.socialAuthService.socialLogin(dto);

    return ApiResponse.success(
      result,
      'Đăng nhập thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
