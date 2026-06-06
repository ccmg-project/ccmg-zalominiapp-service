import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

@Schema({
  timestamps: true,
  collection: 'dictionaries',
  toJSON: { virtuals: true },
  toObject: { virtuals: true },
})
export class Dictionary {
  @Prop({ required: true, trim: true, index: true })
  term: string;

  @Prop({ required: true, trim: true })
  definition: string;

  @Prop({ default: false })
  autoAnnotateEnabled: boolean;

  createdAt?: Date;

  updatedAt?: Date;
}

export type DictionaryDocument = HydratedDocument<Dictionary>;
export const DictionarySchema = SchemaFactory.createForClass(Dictionary);
