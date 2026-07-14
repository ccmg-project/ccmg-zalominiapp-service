import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import type { QuestionLanguage } from 'src/modules/questions/public-api';

@Schema({ _id: false })
export class DictionaryTranslation {
  @Prop({ default: '', trim: true, index: true })
  term: string;

  @Prop({ default: '', trim: true })
  definition: string;
}

const DictionaryTranslationSchema = SchemaFactory.createForClass(
  DictionaryTranslation,
);

@Schema({
  timestamps: true,
  collection: 'dictionaries',
  toJSON: { virtuals: true },
  toObject: { virtuals: true },
})
export class Dictionary {
  // Không lưu term và definition ở root nữa, chuyển vào translations
  @Prop({
    type: Map,
    of: DictionaryTranslationSchema,
    default: {},
  })
  translations: Map<QuestionLanguage, DictionaryTranslation>;

  @Prop({ default: false })
  autoAnnotateEnabled: boolean;

  createdAt?: Date;

  updatedAt?: Date;
}

export type DictionaryDocument = HydratedDocument<Dictionary>;
export const DictionarySchema = SchemaFactory.createForClass(Dictionary);
