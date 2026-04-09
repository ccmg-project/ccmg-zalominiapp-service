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

  // --- Auth provider tracking ---
  @Prop({ type: String, enum: AuthProvider, required: true })
  provider: AuthProvider;

  // --- Zalo-specific fields ---
  @Prop({ unique: true, sparse: true }) // sparse: true cho phép nhiều null
  zaloId?: string;

  // --- Token management ---
  @Prop({ type: [String], default: [] })
  refreshTokens: string[]; // Lưu hashed refresh tokens (blacklist approach)
}

export const UserSchema = SchemaFactory.createForClass(User);

// Index to quickly find users by email or zaloId
UserSchema.index({ email: 1 });
UserSchema.index({ zaloId: 1 });
