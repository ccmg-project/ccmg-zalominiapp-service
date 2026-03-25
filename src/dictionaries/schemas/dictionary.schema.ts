import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

@Schema({ timestamps: true })
export class Dictionary {
  @Prop({ required: true })
  term: string;

  @Prop({ required: true })
  definition: string;
}

export type DictionaryDocument = Dictionary & Document;
export const DictionarySchema = SchemaFactory.createForClass(Dictionary);
