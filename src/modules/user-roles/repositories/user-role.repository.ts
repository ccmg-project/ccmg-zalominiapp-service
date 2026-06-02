import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  UserRole,
  UserRoleDocument,
} from 'src/modules/user-roles/schemas/user-role.schema';

@Injectable()
export class UserRoleRepository {
  constructor(
    @InjectModel(UserRole.name)
    private readonly userRoleModel: Model<UserRoleDocument>,
  ) { }

  async findRoleIdsByUserId(userId: Types.ObjectId): Promise<Types.ObjectId[]> {
    const userRoles = await this.userRoleModel
      .find({ userId })
      .select('roleId')
      .lean();

    return userRoles.map((ur) => ur.roleId);
  }

  async existsByUserIdAndRoleId(
    userId: Types.ObjectId,
    roleId: Types.ObjectId,
  ): Promise<boolean> {
    const count = await this.userRoleModel.countDocuments({ userId, roleId });
    return count > 0;
  }

  async create(data: Partial<UserRole>): Promise<UserRoleDocument> {
    const userRole = new this.userRoleModel(data);
    return userRole.save();
  }
}
