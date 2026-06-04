import type { Request, Response } from 'express';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponse } from 'src/common/response/api-response';
import { AuthRateLimit } from 'src/common/security/auth-rate-limit.decorator';
import { extractAccessTokenFromRequest } from 'src/common/security/auth-token-extractor.util';
import { SecurityLoggerService } from 'src/common/security/security-logger.service';
import { CurrentUser } from 'src/modules/auth/decorators/current-user.decorator';
import { IsPublic } from 'src/modules/auth/decorators/is-public.decorator';
import { AdminLoginRequestDto } from './dto/admin-login.request.dto';
import { AdminAuthService } from './services/admin-auth.service';
import {
  clearAdminAuthCookies,
  parseCookieHeader,
  setAdminAuthCookies,
} from './utils/admin-cookie.util';

@ApiTags('Admin Auth')
@Controller('v1/admin/auth')
export class AdminAuthController {
  constructor(
    private readonly adminAuthService: AdminAuthService,
    private readonly securityLogger: SecurityLoggerService,
  ) {}

  @IsPublic()
  @AuthRateLimit()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiBody({ type: AdminLoginRequestDto })
  @ApiOperation({ summary: 'Đăng nhập tài khoản quản trị' })
  async login(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() dto: AdminLoginRequestDto,
  ) {
    try {
      const result = await this.adminAuthService.login(dto);
      setAdminAuthCookies(
        response,
        result.tokens,
        this.adminAuthService.getCookieOptions(),
      );
      this.securityLogger.logSuccessfulLogin(request, result.user.username);

      return ApiResponse.success(
        { user: result.user },
        'Đăng nhập thành công.',
        HttpStatus.OK,
        request.url,
      );
    } catch (error) {
      this.securityLogger.logFailedLogin(request, dto.username);
      throw error;
    }
  }

  @IsPublic()
  @AuthRateLimit()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Làm mới access token quản trị' })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const refreshToken = this.getCookie(request, 'refreshToken');
    const result = await this.adminAuthService.refresh(refreshToken);
    setAdminAuthCookies(
      response,
      result.tokens,
      this.adminAuthService.getCookieOptions(),
    );

    return ApiResponse.success(
      { user: result.user },
      'Token đã được làm mới.',
      HttpStatus.OK,
      request.url,
    );
  }

  @ApiBearerAuth()
  @Get('me')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Lấy thông tin tài khoản quản trị hiện tại' })
  async me(@Req() request: Request, @CurrentUser('id') userId: string) {
    const user = await this.adminAuthService.getCurrentAdmin(userId);
    return ApiResponse.success(user, 'OK', HttpStatus.OK, request.url);
  }

  @IsPublic()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Đăng xuất phiên quản trị hiện tại' })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const refreshToken = this.getCookie(request, 'refreshToken');
    await this.adminAuthService.logout(
      refreshToken,
      extractAccessTokenFromRequest(request),
    );
    clearAdminAuthCookies(
      response,
      this.adminAuthService.getCookieOptions().baseOptions,
    );
    this.securityLogger.logLogout(request, 'unknown');

    return ApiResponse.success(
      null,
      'Đã đăng xuất thành công.',
      HttpStatus.OK,
      request.url,
    );
  }

  @ApiBearerAuth()
  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Đăng xuất toàn bộ phiên quản trị' })
  async logoutAll(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @CurrentUser('id') userId: string,
  ) {
    await this.adminAuthService.logoutAll(
      userId,
      extractAccessTokenFromRequest(request),
    );
    clearAdminAuthCookies(
      response,
      this.adminAuthService.getCookieOptions().baseOptions,
    );
    this.securityLogger.logLogout(request, userId);

    return ApiResponse.success(
      null,
      'Đã đăng xuất khỏi tất cả thiết bị.',
      HttpStatus.OK,
      request.url,
    );
  }

  private getCookie(request: Request, key: string): string {
    const cookies = parseCookieHeader(request.headers.cookie);
    return cookies[key] || '';
  }
}
