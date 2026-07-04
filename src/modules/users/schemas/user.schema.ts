// src/users/schemas/user.schema.ts
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import {
  isValidVietnamPhoneNumber,
  normalizeVietnamPhoneNumber,
} from 'src/common/utils/vietnam-phone.util';

export type UserDocument = User & Document;

export enum Gender {
  MALE = 'male',
  FEMALE = 'female',
  OTHER = 'other',
}

export enum AuthProvider {
  EMAIL = 'email',
  ZALO = 'zalo',
  GOOGLE = 'google',
  FACEBOOK = 'facebook',
  APPLE = 'apple',
}

export enum UserStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
}

@Schema({ timestamps: true, collection: 'users' })
export class User {
  // --- Common fields ---
  @Prop({ unique: true, sparse: true })
  email?: string;

  @Prop()
  password?: string; // Never expose this in responses

  // Tên đăng nhập dùng cho tài khoản quản trị được migrate từ hệ admin cũ.
  @Prop({ unique: true, sparse: true, trim: true, lowercase: true })
  username?: string;

  @Prop({ required: true })
  name: string;

  // Tên hiển thị riêng cho màn quản trị; nếu không có sẽ dùng name.
  @Prop({ trim: true })
  displayName?: string;

  @Prop({
    trim: true,
    default: '',
    set: (value?: string | null) => normalizeVietnamPhoneNumber(value),
    validate: {
      validator: (value?: string | null) => isValidVietnamPhoneNumber(value),
      message: 'Số điện thoại không hợp lệ.',
    },
  })
  phoneNumber?: string;

  @Prop({ type: String, enum: Gender })
  gender?: Gender;

  @Prop({ type: Date })
  bod?: Date;

  @Prop()
  avatar?: string;

  // --- Auth & Authorization ---
  @Prop({ type: String, enum: AuthProvider, required: true })
  provider: AuthProvider;

  // Trạng thái tài khoản dùng chung cho user mobile và tài khoản quản trị.
  @Prop({ type: String, enum: UserStatus, default: UserStatus.ACTIVE })
  status: UserStatus;

  // Lưu id admin cũ để migration có thể chạy lại an toàn nhiều lần.
  @Prop({ unique: true, sparse: true, trim: true })
  legacyAdminId?: string;

  // --- Zalo-specific fields ---
  @Prop({ unique: true, sparse: true }) // sparse: true cho phép nhiều null
  zaloId?: string;

  @Prop({ unique: true, sparse: true })
  googleId?: string;

  @Prop({ unique: true, sparse: true })
  facebookId?: string;

  @Prop({ unique: true, sparse: true })
  appleId?: string;

  // --- Token management ---
  @Prop({ type: [String], default: [] })
  refreshTokens: string[]; // Lưu hashed refresh tokens (blacklist approach)
}

export const UserSchema = SchemaFactory.createForClass(User);
