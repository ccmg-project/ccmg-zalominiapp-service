import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter } from 'mongoose';

import { Essay, EssayDocument } from '../schemas/essay.schema';
import { NormalizedEssayPayload } from '../services/essay-payload-normalizer.service';

@Injectable()
export class EssayRepository {
  constructor(
    @InjectModel(Essay.name)
    private readonly essayModel: Model<EssayDocument>,
  ) {}

  async create(payload: NormalizedEssayPayload) {
    return new this.essayModel(payload).save();
  }

  async findAll(filter: QueryFilter<EssayDocument> = {}) {
    return this.essayModel
      .find({ ...filter, isDeleted: { $ne: true } })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
  }

  async findByText(search: string): Promise<EssayDocument[]> {
    return this.essayModel
      .find({
        $text: { $search: search },
        isDeleted: { $ne: true },
      })
      .sort({ score: { $meta: 'textScore' }, createdAt: -1 })
      .lean()
      .exec();
  }

  async findById(id: string): Promise<EssayDocument | null> {
    return this.essayModel
      .findOne({ _id: id, isDeleted: { $ne: true } })
      .lean()
      .exec();
  }

  async update(
    id: string,
    payload: NormalizedEssayPayload,
  ): Promise<EssayDocument | null> {
    return this.essayModel
      .findOneAndUpdate(
        { _id: id, isDeleted: { $ne: true } },
        { $set: payload },
        { new: true },
      )
      .lean()
      .exec();
  }

  async softDelete(id: string): Promise<EssayDocument | null> {
    return this.essayModel
      .findOneAndUpdate(
        { _id: id, isDeleted: { $ne: true } },
        { $set: { isDeleted: true, deletedAt: new Date() } },
        { new: true },
      )
      .lean()
      .exec();
  }

  async findDistinctCategories(): Promise<string[]> {
    return this.essayModel.distinct('category', { isDeleted: { $ne: true } });
  }

  async findDuplicateCandidates(excludeId?: string): Promise<EssayDocument[]> {
    const query: QueryFilter<EssayDocument> = { isDeleted: { $ne: true } };
    if (excludeId) {
      query._id = { $ne: excludeId };
    }

    return this.essayModel.find(query, 'content').lean().exec();
  }

  async countAll(): Promise<number> {
    return this.essayModel.countDocuments({}).exec();
  }

  async findAnnotationCleanupTargets(
    dictionaryId: string,
    markerRegex: RegExp,
  ): Promise<any[]> {
    return this.essayModel
      .find(
        {
          $or: [
            { 'annotations.dictionaryId': dictionaryId },
            { content: { $regex: markerRegex } },
          ],
        },
        '_id annotations content',
      )
      .lean()
      .exec();
  }

  async bulkWriteAnnotationUpdates(ops: any[]): Promise<void> {
    if (ops.length === 0) return;
    await this.essayModel.bulkWrite(ops, { ordered: false });
  }
}
