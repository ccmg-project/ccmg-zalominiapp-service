import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type UserDocument = User & Document;

@Schema({ timestamps: true })
export class User {
  @Prop({ unique: true, required: true })
  zaloId: string;

  @Prop()
  name: string;

  @Prop()
  avatar: string;

  @Prop()
  phoneNumber: string; 
}

export const UserSchema = SchemaFactory.createForClass(User);