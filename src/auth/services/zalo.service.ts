// src/auth/services/zalo.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

@Injectable()
export class ZaloService {
  private readonly logger = new Logger(ZaloService.name);

  constructor(
    private configService: ConfigService,
    private readonly httpService: HttpService,
  ) {}

  async getPhoneNumber(
    accessToken: string,
    phoneToken: string,
  ): Promise<string | null> {
    try {
      const secretKey = this.configService.get<string>('ZALO_APP_SECRET');

      if (!secretKey) {
        this.logger.error('❌ ZALO_APP_SECRET is missing!');
        return null;
      }

      const url = 'https://graph.zalo.me/v2.0/me/info';

      const response = await firstValueFrom(
        this.httpService.get(url, {
          params: {
            access_token: accessToken,
            code: phoneToken,
            secret_key: secretKey,
          },
        }),
      );

      if (response.data && response.data.data && response.data.data.number) {
        return response.data.data.number;
      }

      this.logger.warn(
        'Zalo API không trả về số điện thoại:',
        JSON.stringify(response.data),
      );
      return null;
    } catch (error) {
      this.logger.error('Lỗi khi gọi Zalo API:', error.message);
      if (error.response) {
        this.logger.error(
          'Response:',
          error.response.status,
          JSON.stringify(error.response.data),
        );
      }
      return null;
    }
  }

  async sendExamReminder(userId: string, userName: string): Promise<void> {
    try {
      const accessToken = this.configService.get<string>(
        'ZALO_OA_ACCESS_TOKEN',
      );

      if (!accessToken) {
        this.logger.error('❌ ZALO_OA_ACCESS_TOKEN is missing!');
        return;
      }

      const url = 'https://openapi.zalo.me/v3.0/oa/message/transaction';

      const payload = {
        recipient: {
          user_id: userId,
        },
        message: {
          text: `Chào ${userName}, đừng quên hôm nay bạn có bài thi thử cần hoàn thành nhé! Chúc bạn đạt kết quả cao! 💪`,
        },
      };

      await firstValueFrom(
        this.httpService.post(url, payload, {
          headers: {
            access_token: accessToken,
            'Content-Type': 'application/json',
          },
        }),
      );

      this.logger.log(`✅ Đã gửi nhắc nhở cho user: ${userId}`);
    } catch (error) {
      this.logger.error(
        `❌ Lỗi khi gửi tin nhắn cho ${userId}:`,
        error.message,
      );
      if (error.response) {
        this.logger.error('   Response:', JSON.stringify(error.response.data));
      }
    }
  }
}
