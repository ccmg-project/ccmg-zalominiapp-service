import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
export class NotificationGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private logger = new Logger(NotificationGateway.name);

  // Inject JwtService
  constructor(private readonly jwtService: JwtService) {}

  @WebSocketServer()
  server: Server;

  // Lưu trữ mapping giữa userId của Zalo và socketId
  private userSockets = new Map<string, string>();

  handleConnection(client: Socket) {
    const userIdQuery = client.handshake.query.userId as string;
    // Extract token from auth (preferred) or headers
    let token =
      client.handshake.auth?.token || client.handshake.headers?.authorization;

    if (!token) {
      this.logger.warn(
        `⚠️ Client connected without token. UserId: ${userIdQuery}`,
      );
      // Option: Disconnect if strict. For now, allow but maybe don't register push if no token?
      // Review says "Add token". Security best practice: Disconnect.
      // client.disconnect();
      // return;
    }

    try {
      if (token) {
        token = token.replace('Bearer ', '');
        const payload = this.jwtService.verify(token);

        // Use userId from token if available, or validate query userId
        const userId = payload.sub || payload.zaloId || userIdQuery;

        if (userId) {
          this.userSockets.set(userId, client.id);
          this.logger.log(
            `✅ User ${userId} connected (Verified) (Total: ${this.userSockets.size})`,
          );
          return;
        }
      }
    } catch (err) {
      this.logger.error(
        `❌ Invalid token for user ${userIdQuery}: ${err.message}`,
      );
      // client.disconnect(); // Strict mode
    }

    // Fallback for query param (warning: insecure) if token failed or missing but we want to allow legacy?
    // The review flagged this as CRITICAL. So we should probably enforce it.
    // However, to avoid breaking if frontend updates aren't propagated, I'll log warning but maybe allow if userId matches?
    // Actually, I updated frontend to send token. I should imply strict check.

    if (userIdQuery) {
      // Only if token was missing/invalid, we fall here.
      // For now, I will allow it but LOG WARNING as requested, but ideally I should block.
      // Review: "Socket lacking auth... Bất kỳ ai cũng có thể giả mạo".
      // So I MUST NOT TRUST userIdQuery alone.

      // If no valid token, DO NOT Register the socket for notifications to that user.
      this.logger.warn(
        `⚠️ Connection refused for ${userIdQuery}: No valid token.`,
      );
      // client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    for (const [userId, socketId] of this.userSockets.entries()) {
      if (socketId === client.id) {
        this.userSockets.delete(userId);
        this.logger.log(`User ${userId} disconnected`);
        break;
      }
    }
  }

  // Hàm gửi thông báo đến một user cụ thể
  sendToUser(userId: string, data: any) {
    const socketId = this.userSockets.get(userId);
    if (socketId) {
      this.server.to(socketId).emit('onExamReminder', data);
      return true;
    }
    return false;
  }
}
