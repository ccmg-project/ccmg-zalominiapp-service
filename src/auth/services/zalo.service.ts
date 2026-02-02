// src/auth/services/zalo.service.ts
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as CryptoJS from 'crypto-js';

@Injectable()
export class ZaloService {
  constructor(private configService: ConfigService) {}

  // Logic giải mã số điện thoại tách biệt hoàn toàn
  decodePhoneNumber(phoneToken: string): string | null {
    try {
      const secretKey = this.configService.get<string>('ZALO_APP_SECRET');
      if (!secretKey) {
        return null;
      }
      const key = CryptoJS.enc.Base64.parse(secretKey);
      const bytes = CryptoJS.AES.decrypt(phoneToken, key, {
        mode: CryptoJS.mode.ECB,
        padding: CryptoJS.pad.Pkcs7,
      });
      const result = JSON.parse(bytes.toString(CryptoJS.enc.Utf8));
      return result.number; // Zalo trả về object chứa field number
    } catch (error) {
      return null;
    }
  }
}