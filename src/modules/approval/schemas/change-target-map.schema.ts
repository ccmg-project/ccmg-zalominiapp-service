import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { ChangeModule } from '../constants/approval.constants';

@Schema({
  collection: 'change_target_maps',
  timestamps: true,
  strict: true,
})
export class ChangeTargetMap {
  @Prop({
    type: String,
    enum: Object.values(ChangeModule),
    required: true,
    index: true,
  })
  module: ChangeModule;

  @Prop({ required: true, trim: true })
  productionTargetId: string;

  @Prop({ required: true, trim: true })
  testTargetId: string;

  @Prop({ default: '', trim: true })
  sourceRequestId: string;
}

export type ChangeTargetMapDocument = HydratedDocument<ChangeTargetMap>;
export const ChangeTargetMapSchema =
  SchemaFactory.createForClass(ChangeTargetMap);

// Một bản ghi production chỉ có một mapping chính trong từng module.
ChangeTargetMapSchema.index(
  { module: 1, productionTargetId: 1 },
  { unique: true },
);

// Resolve ngược từ test sang production khi apply update/delete.
ChangeTargetMapSchema.index({ module: 1, testTargetId: 1 });
