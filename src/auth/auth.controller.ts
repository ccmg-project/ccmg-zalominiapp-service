// src/auth/auth.controller.ts
import {
  Controller,
  Post,
  Headers,
  UnauthorizedException,
  Body,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { LoginRequestDto } from './dto/login-request.dto';

// src/auth/auth.controller.ts
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  async login(@Body() loginDto: LoginRequestDto) {
    const result = await this.authService.authenticate(loginDto);

    return {
      success: true,
      data: {
        user: this.mapUserToDto(result.user),
        backendToken: result.backendToken,
      },
      message: 'Login successful',
    };
  }

  private mapUserToDto(user: any) {
    return {
      uid: user._id.toString(),
      zaloId: user.zaloId,
      userName: user.name,
      avatar: user.avatar,
      phoneNumber: user.phoneNumber,
    };
  }
}
