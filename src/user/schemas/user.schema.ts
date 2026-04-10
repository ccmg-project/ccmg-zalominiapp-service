// src/user/schemas/user.schema.ts
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type UserDocument = User & Document;

export enum Gender {
  MALE = 'male',
  FEMALE = 'female',
  OTHER = 'other',
}

export enum AuthProvider {
  EMAIL = 'email',
  ZALO = 'zalo',
}

import { Permission } from '../../auth/enums/permission.enum';

@Schema({ timestamps: true })
export class User {
  // --- Common fields ---
  @Prop({ unique: true, sparse: true })
  email?: string;

  @Prop()
  password?: string; // Never expose this in responses

  @Prop({ required: true })
  name: string;

  @Prop()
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

  @Prop({ type: [String], default: ['user'] })
  roles: string[];

  @Prop({ type: [String], enum: Permission, default: [] })
  permissions: Permission[]; // Extra permissions for specific user

  // --- Zalo-specific fields ---
  @Prop({ unique: true, sparse: true }) // sparse: true cho phép nhiều null
  zaloId?: string;

  // --- Token management ---
  @Prop({ type: [String], default: [] })
  refreshTokens: string[]; // Lưu hashed refresh tokens (blacklist approach)
}

export const UserSchema = SchemaFactory.createForClass(User);

<<<<<<< HEAD
// Index to quickly find users by email or zaloId
UserSchema.index({ email: 1 });
UserSchema.index({ zaloId: 1 });
=======
>>>>>>> origin/dev
