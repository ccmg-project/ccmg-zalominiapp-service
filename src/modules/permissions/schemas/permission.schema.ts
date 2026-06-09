// src/permissions/schemas/permission.schema.ts
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type PermissionDocument = Permission & Document;

export enum PermissionAction {
  CREATE = 'create',
  READ = 'read',
  UPDATE = 'update',
  DELETE = 'delete',
}

export enum PermissionResource {
  COURSES = 'courses',
  ESSAYS = 'essays',
  EXAMS = 'exams',
  QUESTIONS = 'questions',
  ANNOUNCEMENTS = 'announcements',
  USERS = 'users',
  ROLES = 'roles',
  PERMISSIONS = 'permissions',
  WRONG_QUESTIONS = 'wrong-questions',
  BANNERS = 'banners',
  DICTIONARIES = 'dictionaries',
  FLASHCARDS = 'flashcards',
  BOOKMARKS = 'bookmarks',
  VIDEO_ADS = 'video-ads',
  REGISTRATION = 'registration',
  STORAGE = 'storage',
  CUSTOM_EXAMS = 'custom-exams',
  NOTIFICATIONS = 'notifications',
}

@Schema({ timestamps: true })
export class Permission {
  @Prop({ type: Types.ObjectId, ref: 'Role', required: true })
  roleId: Types.ObjectId;

  @Prop({ type: String, enum: PermissionAction, required: true })
  action: PermissionAction;

  @Prop({ type: String, enum: PermissionResource, required: true })
  resource: PermissionResource;

  @Prop({ default: true })
  allowed: boolean;
}

export const PermissionSchema = SchemaFactory.createForClass(Permission);
PermissionSchema.index({ roleId: 1 });
PermissionSchema.index({ roleId: 1, action: 1, resource: 1 }, { unique: true });
