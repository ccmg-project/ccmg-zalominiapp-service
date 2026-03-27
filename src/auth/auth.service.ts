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
    // 1. Lấy thông tin user — server-side nếu client không gửi
    let userInfo = dto.userInfo;
    if (!userInfo?.zaloId) {
      const fetched = await this.zaloService.getUserInfoFromToken(
        dto.accessToken,
      );
      if (!fetched) {
        throw new UnauthorizedException('Không thể xác thực người dùng Zalo');
      }
      userInfo = fetched;
    }

    // 2. Lấy số điện thoại qua Zalo API (nếu có)
    const updateData: any = { ...userInfo };

    if (dto.phoneToken && dto.accessToken) {
      const phoneNumber = await this.zaloService.getPhoneNumber(
        dto.accessToken,
        dto.phoneToken,
      );

      if (phoneNumber) {
        updateData.phoneNumber = phoneNumber;
      }
    }

    const user = await this.userRepository.createOrUpdate(
      userInfo.zaloId,
      updateData,
    );

    // 3. Ký Token
    const backendToken = this.jwtService.sign({
      sub: user._id,
      zaloId: user.zaloId,
    });

    return { user, backendToken };
  }
}
