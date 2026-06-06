import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type TtsAbbreviationDocument = HydratedDocument<TtsAbbreviation>;

@Schema({
  timestamps: true,
  collection: 'tts_abbreviations',
  toJSON: { virtuals: true },
  toObject: { virtuals: true },
})
export class TtsAbbreviation {
  @Prop({ required: true, trim: true })
  abbreviation: string;

  @Prop({ required: true, trim: true, unique: true, index: true })
  abbreviationKey: string;

  @Prop({ required: true, trim: true })
  expansion: string;

  @Prop({ default: true, index: true })
  isActive: boolean;

  @Prop({ default: 0, index: true })
  priority: number;

  createdAt?: Date;

  updatedAt?: Date;
}

export const TtsAbbreviationSchema =
  SchemaFactory.createForClass(TtsAbbreviation);
