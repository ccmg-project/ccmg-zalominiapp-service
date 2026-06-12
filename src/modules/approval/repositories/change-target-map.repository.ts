import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  APPROVAL_CONNECTION_NAME,
  ChangeModule,
} from '../constants/approval.constants';
import {
  ChangeTargetMap,
  ChangeTargetMapDocument,
} from '../schemas/change-target-map.schema';

@Injectable()
export class ChangeTargetMapRepository {
  constructor(
    @InjectModel(ChangeTargetMap.name, APPROVAL_CONNECTION_NAME)
    private readonly changeTargetMapModel: Model<ChangeTargetMapDocument>,
  ) {}

  /**
   * Resolve production id từ test id khi apply UPDATE hoặc DELETE.
   */
  async findProductionId(
    module: ChangeModule,
    testTargetId: string,
  ): Promise<string> {
    const map = await this.changeTargetMapModel
      .findOne({ module, testTargetId })
      .lean()
      .exec();
    return String(map?.productionTargetId || '');
  }

  /**
   * Resolve test id từ production id khi cần stage dữ liệu trên DB test.
   */
  async findTestId(
    module: ChangeModule,
    productionTargetId: string,
  ): Promise<string> {
    const map = await this.changeTargetMapModel
      .findOne({ module, productionTargetId })
      .lean()
      .exec();
    return String(map?.testTargetId || '');
  }

  /**
   * Ghi mapping sau khi apply CREATE hoặc resolve được cặp ID tương ứng.
   */
  async upsert(input: {
    module: ChangeModule;
    productionTargetId: string;
    testTargetId: string;
    sourceRequestId?: string;
  }): Promise<void> {
    await this.changeTargetMapModel
      .findOneAndUpdate(
        {
          module: input.module,
          productionTargetId: input.productionTargetId,
        },
        {
          $set: {
            testTargetId: input.testTargetId,
            sourceRequestId: input.sourceRequestId || '',
          },
        },
        { upsert: true, new: true },
      )
      .exec();
  }

  /**
   * Xóa mapping khi bản ghi production đã bị xóa.
   */
  async removeByProductionId(
    module: ChangeModule,
    productionTargetId: string,
  ): Promise<void> {
    await this.changeTargetMapModel
      .deleteOne({ module, productionTargetId })
      .exec();
  }
}
