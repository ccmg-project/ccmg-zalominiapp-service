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
    private readonly zaloService: ZaloService,
  ) {}

  async authenticate(dto: LoginRequestDto): Promise<IAuthResponse> {
    // 1. Lấy số điện thoại qua Zalo API
    let phoneNumber = '';
    if (dto.phoneToken && dto.accessToken) {
      phoneNumber =
        (await this.zaloService.getPhoneNumber(
          dto.accessToken,
          dto.phoneToken,
        )) || '';
    }

    const user = await this.userRepository.createOrUpdate(dto.userInfo.zaloId, {
      ...dto.userInfo,
      phoneNumber,
    });

    // 2. Ký Token
    const backendToken = this.jwtService.sign({
      sub: user._id,
      zaloId: user.zaloId,
    });

    return { user, backendToken };
  }
}
