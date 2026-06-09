import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationRepository } from '../repositories/notification.repository';
import { NotificationGateway } from '../notification.gateway';
import { NotificationDocument } from '../schemas/notification.schema';
import { CreateNotificationRequestDto } from '../dto/request/create-notification.request.dto';
import { QueryNotificationRequestDto } from '../dto/request/query-notification.request.dto';
import { Types } from 'mongoose';

@Injectable()
export class NotificationService {
  constructor(
    private readonly notificationRepository: NotificationRepository,
    private readonly notificationGateway: NotificationGateway,
  ) {}

  /**
   * Admin tạo notification và push realtime qua WebSocket.
   */
  async createAndNotify(
    dto: CreateNotificationRequestDto,
  ): Promise<NotificationDocument> {
    const data: any = {
      title: dto.title,
      message: dto.message,
      type: dto.type,
      recipientId: dto.recipientId
        ? new Types.ObjectId(dto.recipientId)
        : null,
      metadata: dto.metadata || null,
    };

    const notification = await this.notificationRepository.create(data);

    const pushData = {
      _id: notification._id,
      title: notification.title,
      message: notification.message,
      type: notification.type,
      metadata: notification.metadata,
      createdAt: (notification as any).createdAt,
    };

    if (dto.recipientId) {
      this.notificationGateway.sendNotification(dto.recipientId, pushData);
    } else {
      this.notificationGateway.broadcastNotification(pushData);
    }

    return notification;
  }

  /**
   * User lấy danh sách notification của mình (có phân trang).
   */
  async getMyNotifications(
    userId: string,
    query: QueryNotificationRequestDto,
  ): Promise<{ data: NotificationDocument[]; total: number; page: number; limit: number }> {
    const result = await this.notificationRepository.findByRecipient(userId, query);
    return {
      ...result,
      page: query.page || 1,
      limit: query.limit || 20,
    };
  }

  /**
   * User đếm notification chưa đọc.
   */
  async getUnreadCount(userId: string): Promise<number> {
    return this.notificationRepository.countUnread(userId);
  }

  /**
   * User đánh dấu 1 notification đã đọc.
   */
  async markAsRead(id: string, userId: string): Promise<NotificationDocument> {
    const notification = await this.notificationRepository.markAsRead(id, userId);
    if (!notification) {
      throw new NotFoundException(`Không tìm thấy thông báo với ID ${id}`);
    }
    return notification;
  }

  /**
   * User đánh dấu tất cả notification đã đọc.
   */
  async markAllAsRead(userId: string): Promise<void> {
    await this.notificationRepository.markAllAsRead(userId);
  }

  /**
   * Admin lấy tất cả notification (có phân trang).
   */
  async findAll(
    query: QueryNotificationRequestDto,
  ): Promise<{ data: NotificationDocument[]; total: number; page: number; limit: number }> {
    const result = await this.notificationRepository.findAll(query);
    return {
      ...result,
      page: query.page || 1,
      limit: query.limit || 20,
    };
  }
}
