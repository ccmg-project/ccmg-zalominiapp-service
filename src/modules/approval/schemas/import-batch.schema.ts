import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import {
  ChangeBatchType,
  ChangeModule,
  ImportBatchStatus,
} from '../constants/approval.constants';
import { ApprovalActorSchema } from './approval-shared.schema';

@Schema({ _id: false })
export class ImportBatchSummary {
  @Prop({ default: 0, min: 0 })
  total: number;

  @Prop({ default: 0, min: 0 })
  createCount: number;

  @Prop({ default: 0, min: 0 })
  updateCount: number;

  @Prop({ default: 0, min: 0 })
  warningCount: number;

  @Prop({ default: 0, min: 0 })
  errorCount: number;

  @Prop({ default: 0, min: 0 })
  skippedCount: number;

  @Prop({ default: 0, min: 0 })
  pendingCount: number;

  @Prop({ default: 0, min: 0 })
  appliedCount: number;

  @Prop({ default: 0, min: 0 })
  rejectedCount: number;

  @Prop({ default: 0, min: 0 })
  failedCount: number;
}

@Schema({
  collection: 'import_batches',
  timestamps: true,
  strict: true,
})
export class ImportBatch {
  @Prop({ required: true, unique: true, trim: true })
  batchId: string;

  @Prop({
    type: String,
    enum: Object.values(ChangeModule),
    required: true,
    index: true,
  })
  module: ChangeModule;

  @Prop({
    type: String,
    enum: Object.values(ChangeBatchType),
    required: true,
    index: true,
  })
  batchType: ChangeBatchType;

  @Prop({ default: '', trim: true, index: true })
  category: string;

  @Prop({ default: '', trim: true })
  fileName: string;

  @Prop({ default: '', trim: true })
  sheetName: string;

  @Prop({ type: ApprovalActorSchema, required: true })
  createdBy: ApprovalActorSchema;

  @Prop({
    type: String,
    enum: Object.values(ImportBatchStatus),
    default: ImportBatchStatus.PENDING_ALL,
    required: true,
    index: true,
  })
  status: ImportBatchStatus;

  @Prop({ type: ImportBatchSummary, default: () => ({}) })
  summary: ImportBatchSummary;

  createdAt?: Date;
  updatedAt?: Date;
}

export type ImportBatchDocument = HydratedDocument<ImportBatch>;
export const ImportBatchSchema = SchemaFactory.createForClass(ImportBatch);

// Tối ưu màn hình quản trị lô duyệt theo trạng thái, module, category và người tạo.
ImportBatchSchema.index({ status: 1, createdAt: -1 });
ImportBatchSchema.index({ module: 1, createdAt: -1 });
ImportBatchSchema.index({ category: 1, createdAt: -1 });
ImportBatchSchema.index({ 'createdBy.username': 1, createdAt: -1 });
