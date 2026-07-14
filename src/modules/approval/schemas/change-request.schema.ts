import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import {
  ChangeBatchType,
  ChangeModule,
  ChangeOperation,
  ChangeStatus,
} from '../constants/approval.constants';
import {
  ApprovalActorSchema,
  ApprovalApplyInfo,
  ApprovalReviewInfo,
  ApprovalRollbackInfo,
} from './approval-shared.schema';

@Schema({ _id: false })
export class ChangeRequestPreview {
  @Prop({ type: Object, default: null })
  before?: Record<string, unknown> | null;

  @Prop({ type: Object, default: null })
  after?: Record<string, unknown> | null;

  @Prop({ type: [String], default: [] })
  changedFields: string[];
}

@Schema({ _id: false })
export class ChangeRequestStagingInfo {
  @Prop({ default: '', trim: true })
  testTargetId: string;

  @Prop({ type: Date, default: null })
  stagedAt?: Date | null;
}

@Schema({
  collection: 'change_requests',
  timestamps: true,
  strict: true,
})
export class ChangeRequest {
  @Prop({ required: true, unique: true, trim: true })
  requestId: string;

  @Prop({ required: true, unique: true, trim: true })
  idempotencyKey: string;

  @Prop({
    type: String,
    enum: Object.values(ChangeModule),
    required: true,
    index: true,
  })
  module: ChangeModule;

  @Prop({
    type: String,
    enum: Object.values(ChangeOperation),
    required: true,
    index: true,
  })
  operation: ChangeOperation;

  @Prop({
    type: String,
    enum: Object.values(ChangeStatus),
    default: ChangeStatus.PENDING,
    required: true,
    index: true,
  })
  status: ChangeStatus;

  @Prop({ default: '', trim: true, index: true })
  category: string;

  @Prop({ default: '', trim: true })
  topicId: string;

  @Prop({ default: '', trim: true })
  targetId: string;

  @Prop({ default: '', trim: true, index: true })
  batchId: string;

  @Prop({
    type: String,
    enum: [...Object.values(ChangeBatchType), ''],
    default: '',
  })
  batchType: ChangeBatchType | '';

  @Prop({ default: 0, min: 0 })
  batchOrder: number;

  @Prop({ default: '', trim: true })
  batchStt: string;

  @Prop({ default: '', trim: true })
  targetLabel: string;

  @Prop({ default: '', trim: true })
  summary: string;

  @Prop({ type: Object, default: null })
  payload?: Record<string, unknown> | null;

  @Prop({ type: ChangeRequestPreview, default: () => ({}) })
  preview: ChangeRequestPreview;

  @Prop({ type: ApprovalActorSchema, required: true })
  requestedBy: ApprovalActorSchema;

  @Prop({ type: ChangeRequestStagingInfo, default: () => ({}) })
  staging: ChangeRequestStagingInfo;

  @Prop({ type: ApprovalReviewInfo, default: () => ({}) })
  review: ApprovalReviewInfo;

  @Prop({ type: ApprovalApplyInfo, default: () => ({}) })
  apply: ApprovalApplyInfo;

  @Prop({ type: ApprovalRollbackInfo, default: () => ({}) })
  rollback: ApprovalRollbackInfo;

  createdAt?: Date;
  updatedAt?: Date;
}

export type ChangeRequestDocument = HydratedDocument<ChangeRequest>;
export const ChangeRequestSchema = SchemaFactory.createForClass(ChangeRequest);

// Tối ưu truy vấn danh sách, chi tiết và thao tác theo trạng thái duyệt.
ChangeRequestSchema.index({ status: 1, createdAt: -1 });
ChangeRequestSchema.index({ module: 1, targetId: 1, createdAt: -1 });
ChangeRequestSchema.index({ batchId: 1, batchOrder: 1, createdAt: 1 });
ChangeRequestSchema.index({ 'requestedBy.username': 1, createdAt: -1 });
