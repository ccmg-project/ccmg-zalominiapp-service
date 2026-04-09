import type { Request } from 'express';
import {
  Controller, Post, Get, Patch, Body, Req,
  UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { UserService } from 'src/user/user.service';
import { RegisterRequestDto } from './dto/request/register.request.dto';
import { LoginRequestDto } from './dto/request/login.request.dto';
import { ZaloLoginRequestDto } from './dto/request/zalo-login.request.dto';
import { RefreshTokenRequestDto } from './dto/request/refresh-token.request.dto';
import { JwtAuthGuard, JwtPayload } from './guards/jwt-auth.guard';
import { UpdateProfileRequestDto } from './dto/request/update-profile.request.dto';
import { ApiResponse } from 'src/common/response/api-response';


@ApiTags('Auth')
@Controller('v1')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly userService: UserService,
  ) {}
 
  // ── Email Auth ──────────────────────────────────────────────────────────
 
  @Post('auth/register')
  @HttpCode(HttpStatus.CREATED)
  async register(@Req() req: Request, @Body() dto: RegisterRequestDto) {
    const result = await this.authService.register(dto);
    return ApiResponse.success(result, 'Đăng ký thành công', HttpStatus.CREATED, req.url);
  }
 
  @Post('auth/login')
  @HttpCode(HttpStatus.OK)
  async login(@Req() req: Request, @Body() dto: LoginRequestDto) {
    const result = await this.authService.login(dto);
    return ApiResponse.success(result, 'Đăng nhập thành công', HttpStatus.OK, req.url);
  }
 
  // ── Zalo Auth ───────────────────────────────────────────────────────────
 
  @Post('auth/zalo-login')
  @HttpCode(HttpStatus.OK)
  async zaloLogin(@Req() req: Request, @Body() dto: ZaloLoginRequestDto) {
    const result = await this.authService.zaloLogin(dto);
    return ApiResponse.success(result, 'Đăng nhập Zalo thành công', HttpStatus.OK, req.url);
  }
 
  // ── Token ───────────────────────────────────────────────────────────────
 
  @Post('auth/refresh-token')
  @HttpCode(HttpStatus.OK)
  async refreshToken(@Req() req: Request, @Body() dto: RefreshTokenRequestDto) {
    const tokens = await this.authService.refreshToken(dto);
    return ApiResponse.success(tokens, 'Token đã được làm mới', HttpStatus.OK, req.url);
  }
 
  @Post('auth/logout')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async logout(@Req() req: Request, @Body() dto: RefreshTokenRequestDto) {
    const user = req['user'] as JwtPayload;
    await this.authService.logout(user.sub, dto.refreshToken);
    return ApiResponse.success(null, 'Đăng xuất thành công', HttpStatus.OK, req.url);
  }
 
  // ── User ─────────────────────────────────────────────────────────────────
 
  @Get('auth/me')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  async getMe(@Req() req: Request) {
    const user = req['user'] as JwtPayload;
    const profile = await this.userService.getProfile(user.sub);
    return ApiResponse.success(profile, 'OK', HttpStatus.OK, req.url);
  }
 
  @Patch('users/me')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  async updateMe(@Req() req: Request, @Body() dto: UpdateProfileRequestDto) {
    const user = req['user'] as JwtPayload;
    const updated = await this.userService.updateProfile(user.sub, dto);
    return ApiResponse.success(updated, 'Cập nhật thành công', HttpStatus.OK, req.url);
  }
}