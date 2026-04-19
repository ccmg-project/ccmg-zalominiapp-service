import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import mongoose, { Model, QueryFilter } from 'mongoose';

import { Essay, EssayDocument } from '../schemas/essay.schema';
import { CreateEssayRequestDto } from '../dto/request/create-essay.request.dto';
import { UpdateEssayRequestDto } from '../dto/request/update-essay.request.dto';

export class EssayRepository {
  constructor(
    @InjectModel(Essay.name)
    private readonly essayModel: Model<EssayDocument>,
  ) {}

  async create(dto: CreateEssayRequestDto) {
    return new this.essayModel(dto).save();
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
    dto: UpdateEssayRequestDto,
  ): Promise<EssayDocument | null> {
    return this.essayModel
      .findOneAndUpdate(
        { _id: id, isDeleted: { $ne: true } },
        { $set: dto },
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
}
