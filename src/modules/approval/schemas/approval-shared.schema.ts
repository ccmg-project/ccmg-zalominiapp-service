import { Prop, Schema } from '@nestjs/mongoose';

@Schema({ _id: false })
export class ApprovalActorSchema {
  @Prop({ required: true, trim: true })
  id: string;

  @Prop({ required: true, trim: true })
  username: string;

  @Prop({ default: '', trim: true })
  displayName: string;

  @Prop({ type: [String], default: [] })
  roles: string[];
}

@Schema({ _id: false })
export class ApprovalReviewInfo {
  @Prop({ type: ApprovalActorSchema, default: null })
  reviewedBy?: ApprovalActorSchema | null;

  @Prop({ type: Date, default: null })
  reviewedAt?: Date | null;

  @Prop({ default: '', trim: true })
  reviewNote?: string;
}

@Schema({ _id: false })
export class ApprovalApplyInfo {
  @Prop({ type: Date, default: null })
  appliedAt?: Date | null;

  @Prop({ type: ApprovalActorSchema, default: null })
  appliedBy?: ApprovalActorSchema | null;

  @Prop({ type: Object, default: null })
  applyResult?: Record<string, unknown> | null;

  @Prop({ default: '', trim: true })
  lastError?: string;
}

@Schema({ _id: false })
export class ApprovalRollbackInfo {
  @Prop({ type: Date, default: null })
  attemptedAt?: Date | null;

  @Prop({ type: Date, default: null })
  rolledBackAt?: Date | null;

  @Prop({ default: '', trim: true })
  status?: string;

  @Prop({ type: Object, default: null })
  rollbackResult?: Record<string, unknown> | null;

  @Prop({ default: '', trim: true })
  lastError?: string;
}
