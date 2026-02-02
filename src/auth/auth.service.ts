// src/auth/auth.service.ts
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { lastValueFrom } from 'rxjs';
import { UserRepository } from '../user/repositories/user.repository';
import { ZaloService } from './services/zalo.service';
import { IAuthResponse, LoginRequestDto } from './dto/login-request.dto';
import { JwtService } from '@nestjs/jwt';

// src/auth/auth.service.ts
@Injectable()
export class AuthService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly jwtService: JwtService,
    private readonly zaloService: ZaloService, // Inject ZaloService
  ) {}

  async authenticate(dto: LoginRequestDto): Promise<IAuthResponse> {
    // 1. Giải mã số điện thoại qua Service chuyên biệt
    const phoneNumber = dto.phoneToken 
      ? this.zaloService.decodePhoneNumber(dto.phoneToken) 
      : null;

    const user = await this.userRepository.createOrUpdate(dto.userInfo.zaloId, {
      ...dto.userInfo,
    });

    // 3. Ký Token
    const backendToken = this.jwtService.sign({ sub: user._id, zaloId: user.zaloId });

    return { user, backendToken };
  }
}