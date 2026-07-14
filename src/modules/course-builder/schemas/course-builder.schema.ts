import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema } from 'mongoose';

export type CourseBuilderDocument = CourseBuilder & Document;

@Schema({ timestamps: true, collection: 'course_builders' })
export class CourseBuilder {
  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  slug: string;

  @Prop({ unique: true, sparse: true })
  subdomain?: string;

  @Prop()
  tag?: string;

  @Prop({ default: '' })
  draftDesignData: string;

  @Prop({ default: '' })
  publishedDesignData: string;

  @Prop()
  title?: string;

  @Prop()
  description?: string;

  @Prop()
  thumbnail?: string;

  @Prop()
  liveUrl?: string;

  @Prop({ type: [String], default: [] })
  requiredVariable: string[];

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
  createdBy?: MongooseSchema.Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
  updatedBy?: MongooseSchema.Types.ObjectId;

  @Prop({ enum: ['draft', 'published', 'archived'], default: 'draft' })
  status: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'CourseBuilder',
    default: null,
  })
  parentProject?: MongooseSchema.Types.ObjectId;

  @Prop({ default: true })
  isTemplate: boolean;

  @Prop({ default: 0 })
  clonedCount: number;
}

export const CourseBuilderSchema = SchemaFactory.createForClass(CourseBuilder);
