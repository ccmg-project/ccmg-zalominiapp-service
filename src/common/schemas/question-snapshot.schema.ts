import { Prop, Schema } from '@nestjs/mongoose';

@Schema({ _id: false })
export class OptionSnapshot {
  @Prop({ required: true })
  key: string;

  @Prop({ required: true })
  text: string;

  @Prop({ required: true })
  isCorrect: boolean;

  @Prop({ required: false })
  audioKey?: string;
}

@Schema({ _id: false })
export class QuestionSnapshot {
  @Prop({ required: true })
  content: string;

  @Prop({ required: false })
  audioKey?: string;

  @Prop({ type: [OptionSnapshot], required: true })
  options: OptionSnapshot[];

  @Prop()
  explanation?: string;
}
