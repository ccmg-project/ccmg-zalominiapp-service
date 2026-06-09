import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway()
export class NotificationGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(NotificationGateway.name);
  private readonly userSockets = new Map<string, string>();

  constructor(private readonly jwtService: JwtService) {}

  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {
    const userIdQuery = client.handshake.query.userId as string;
    const token = this.extractSocketToken(client);

    if (!token) {
      this.logger.warn(`Socket thiếu token. UserId: ${userIdQuery}`);
      return;
    }

    try {
      const payload = this.jwtService.verify(token);
      const userId = payload.sub || payload.zaloId || userIdQuery;

      if (userId) {
        this.userSockets.set(userId, client.id);
        this.logger.log(
          `User ${userId} đã kết nối socket. Tổng số: ${this.userSockets.size}`,
        );
      }
    } catch (error: unknown) {
      this.logger.warn(
        `Socket token không hợp lệ cho user ${userIdQuery}: ${this.getSocketErrorMessage(error)}`,
      );
    }
  }

  handleDisconnect(client: Socket) {
    for (const [userId, socketId] of this.userSockets.entries()) {
      if (socketId === client.id) {
        this.userSockets.delete(userId);
        this.logger.log(`User ${userId} đã ngắt kết nối socket`);
        break;
      }
    }
  }

  sendToUser(userId: string, data: any) {
    const socketId = this.userSockets.get(userId);
    if (!socketId) return false;

    this.server.to(socketId).emit('onExamReminder', data);
    return true;
  }

  sendNotification(userId: string, data: any): boolean {
    const socketId = this.userSockets.get(userId);
    if (socketId) {
      this.server.to(socketId).emit('onNotification', data);
      this.logger.log(`Notification sent to user ${userId}`);
      return true;
    }
    this.logger.warn(`User ${userId} not connected, notification not pushed`);
    return false;
  }

  broadcastNotification(data: any): void {
    this.server.emit('onNotification', data);
    this.logger.log(`Notification broadcast to all (${this.userSockets.size} connected)`);
  }

  private extractSocketToken(client: Socket): string {
    const token =
      client.handshake.auth?.token || client.handshake.headers?.authorization;

    return typeof token === 'string' ? token.replace('Bearer ', '') : '';
  }

  private getSocketErrorMessage(error: unknown): string {
    // Chuẩn hóa lỗi xác thực socket để tránh phụ thuộc kiểu exception của thư viện JWT.
    if (error instanceof Error && error.message) return error.message;

    return 'Token không hợp lệ';
  }
}
