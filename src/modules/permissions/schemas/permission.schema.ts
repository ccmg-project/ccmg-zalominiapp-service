// src/permissions/schemas/permission.schema.ts
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type PermissionDocument = Permission & Document;

@Schema({ timestamps: true, collection: 'permissions' })
export class Permission {
  @Prop({
    required: true,
    unique: true,
    sparse: true,
    trim: true,
    lowercase: true,
  })
  key: string;

  @Prop({ type: String, required: true, trim: true, lowercase: true })
  action: string;

  @Prop({ type: String, required: true, trim: true, lowercase: true })
  resource: string;

  @Prop({ type: String, default: '' })
  description: string;

  @Prop({ type: String, default: 'general', trim: true, lowercase: true })
  group: string;

  @Prop({ default: true })
  isActive: boolean;
}

export const PermissionSchema = SchemaFactory.createForClass(Permission);
PermissionSchema.index({ action: 1, resource: 1 });
