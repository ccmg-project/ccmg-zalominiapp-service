import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';

@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
export class NotificationGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private logger = new Logger(NotificationGateway.name);

  @WebSocketServer()
  server: Server;

  // Lưu trữ mapping giữa userId của Zalo và socketId
  private userSockets = new Map<string, string>();

  handleConnection(client: Socket) {
    const userId = client.handshake.query.userId as string;

    if (userId) {
      this.userSockets.set(userId, client.id);
      this.logger.log(
        `✅ User ${userId} connected (Total: ${this.userSockets.size})`,
      );
    } else {
      this.logger.warn(`⚠️  Client connected without userId`);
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
