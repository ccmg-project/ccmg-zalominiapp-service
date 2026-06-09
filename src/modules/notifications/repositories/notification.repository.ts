import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Notification,
  NotificationDocument,
} from '../schemas/notification.schema';
import { QueryNotificationRequestDto } from '../dto/request/query-notification.request.dto';

@Injectable()
export class NotificationRepository {
  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
  ) {}

  async create(data: Partial<Notification>): Promise<NotificationDocument> {
    const notification = new this.notificationModel(data);
    return notification.save();
  }

  /**
   * Lấy notification của user (bao gồm cả broadcast: recipientId = null).
   */
  async findByRecipient(
    userId: string,
    query: QueryNotificationRequestDto,
  ): Promise<{ data: NotificationDocument[]; total: number }> {
    const filter: Record<string, any> = {
      $or: [
        { recipientId: new Types.ObjectId(userId) },
        { recipientId: null },
      ],
    };

    if (query.isRead !== undefined) {
      filter.isRead = query.isRead;
    }
    if (query.type) {
      filter.type = query.type;
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.notificationModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.notificationModel.countDocuments(filter).exec(),
    ]);

    return { data, total };
  }

  async countUnread(userId: string): Promise<number> {
    return this.notificationModel
      .countDocuments({
        $or: [
          { recipientId: new Types.ObjectId(userId) },
          { recipientId: null },
        ],
        isRead: false,
      })
      .exec();
  }

  async markAsRead(
    id: string,
    userId: string,
  ): Promise<NotificationDocument | null> {
    return this.notificationModel
      .findOneAndUpdate(
        {
          _id: id,
          $or: [
            { recipientId: new Types.ObjectId(userId) },
            { recipientId: null },
          ],
        },
        { isRead: true, readAt: new Date() },
        { new: true },
      )
      .exec();
  }

  async markAllAsRead(userId: string): Promise<void> {
    await this.notificationModel
      .updateMany(
        {
          $or: [
            { recipientId: new Types.ObjectId(userId) },
            { recipientId: null },
          ],
          isRead: false,
        },
        { isRead: true, readAt: new Date() },
      )
      .exec();
  }

  async findAll(query: QueryNotificationRequestDto): Promise<{ data: NotificationDocument[]; total: number }> {
    const filter: Record<string, any> = {};

    if (query.isRead !== undefined) {
      filter.isRead = query.isRead;
    }
    if (query.type) {
      filter.type = query.type;
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.notificationModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.notificationModel.countDocuments(filter).exec(),
    ]);

    return { data, total };
  }
}
