import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Role, RoleDocument } from '../schemas/role.schema';

@Injectable()
export class RoleRepository {
  constructor(
    @InjectModel(Role.name)
    private readonly roleModel: Model<RoleDocument>,
  ) {}

  async create(data: Partial<Role>): Promise<RoleDocument> {
    const role = new this.roleModel(data);
    return role.save();
  }

  async findAll(): Promise<RoleDocument[]> {
    return this.roleModel.find().sort({ name: 1 }).exec();
  }

  async findById(id: string): Promise<RoleDocument | null> {
    return this.roleModel.findById(id).exec();
  }

  async findByName(name: string): Promise<RoleDocument | null> {
    return this.roleModel.findOne({ name }).exec();
  }

  async findByNames(names: string[]): Promise<RoleDocument[]> {
    return this.roleModel.find({ name: { $in: names } }).exec();
  }

  async update(id: string, data: Partial<Role>): Promise<RoleDocument | null> {
    return this.roleModel.findByIdAndUpdate(id, data, { new: true }).exec();
  }

  async delete(id: string): Promise<RoleDocument | null> {
    return this.roleModel.findByIdAndDelete(id).exec();
  }

  async findByIds(ids: Types.ObjectId[]) {
    return this.roleModel
      .find({
        _id: { $in: ids },
        isActive: { $ne: false },
      })
      .lean();
  }

  async findAllLean() {
    return this.roleModel.find().sort({ name: 1 }).lean();
  }

  async countByIds(ids: Types.ObjectId[]): Promise<number> {
    return this.roleModel.countDocuments({ _id: { $in: ids } });
  }

  async createRole(data: {
    name: string;
    description?: string;
    isSystem?: boolean;
    isActive?: boolean;
  }) {
    return this.roleModel.create(data);
  }

  async updateRole(
    id: string,
    data: Partial<Pick<Role, 'name' | 'description' | 'isActive'>>,
  ) {
    return this.roleModel.findByIdAndUpdate(id, { $set: data }, { new: true });
  }
}
