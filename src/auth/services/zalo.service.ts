// src/auth/services/zalo.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { NotificationGateway } from '../../notifications/notification.gateway';

@Injectable()
export class ZaloService {
  private readonly logger = new Logger(ZaloService.name);

  constructor(
    private configService: ConfigService,
    private readonly httpService: HttpService,
    private readonly notificationGateway: NotificationGateway,
  ) { }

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

  // async sendExamReminder(userId: string, userName: string): Promise<void> {
  //   // Gửi thông báo qua WebSocket
  //   const isSentViaSocket = this.notificationGateway.sendToUser(userId, {
  //     message: `Chào ${userName}, đến giờ luyện đề rồi!`,
  //     type: 'EXAM_REMINDER',
  //   });

  //   if (isSentViaSocket) {
  //     this.logger.log(`⚡ Đã gửi thông báo qua WebSocket cho: ${userId}`);
  //     return;
  //   } else {
  //     this.logger.warn(
  //       `User ${userId} chưa kết nối socket. Không thể gửi thông báo realtime.`,
  //     );
  //   }

  //   // Nếu không gửi qua socket, thì gọi API Zalo
  //   try {
  //     const accessToken = this.configService.get<string>(
  //       'ZALO_OA_ACCESS_TOKEN',
  //     );

  //     if (!accessToken) {
  //       this.logger.error('❌ ZALO_OA_ACCESS_TOKEN is missing!');
  //       return;
  //     }

  //     // Sử dụng API v3.0 Transaction để gửi thông báo dạng giao dịch
  //     const url = 'https://openapi.zalo.me/v3.0/oa/message/transaction';

  //     const payload = {
  //       recipient: {
  //         user_id: userId,
  //       },
  //       message: {
  //         text: `Chào ${userName}, đến giờ vào ôn luyện rồi! Chúc bạn có một buổi học hiệu quả nhé. 💪`,
  //       },
  //     };

  //     const response = await firstValueFrom(
  //       this.httpService.post(url, payload, {
  //         headers: {
  //           access_token: accessToken,
  //           'Content-Type': 'application/json',
  //         },
  //       }),
  //     );

  //     this.logger.log(
  //       'Zalo API Raw Response: ' + JSON.stringify(response.data),
  //     );

  //     if (response.data.error === 0) {
  //       this.logger.log(`✅ Gửi tin nhắn thành công cho: ${userId}`);
  //     } else {
  //       this.logger.warn(
  //         `❌ Lỗi từ Zalo: ${response.data.message} (${response.data.error})`,
  //       );

  //       if (response.data.error === -224) {
  //         this.logger.warn(
  //           '👉 Gợi ý: Gói Zalo OA hiện tại (Free) bị giới hạn tính năng gửi tin nhắn chủ động.',
  //         );
  //         this.logger.warn(
  //           '👉 Giải pháp: Người dùng cần nhắn tin cho OA trước, sau đó gửi tin nhắn dạng "Response" trong vòng 48h.',
  //         );
  //       }
  //     }
  //   } catch (error) {
  //     this.logger.error(`❌ Lỗi hệ thống: ${error.message}`);
  //   }
  // }
}
