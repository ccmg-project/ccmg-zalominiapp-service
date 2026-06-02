import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type LessonDocument = Lesson & Document;

@Schema({ timestamps: true })
export class Lesson {
  @Prop({ type: Types.ObjectId, ref: 'Topic', required: true, index: true })
  topicId: Types.ObjectId;

  @Prop({ required: true })
  name: string;

  @Prop()
  content: string;

  @Prop()
  videoUrl: string;

  @Prop({ required: true })
  order: number;
}

export const LessonSchema = SchemaFactory.createForClass(Lesson);
