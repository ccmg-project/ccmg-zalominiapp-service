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

  async findUserIdsByRoleId(roleId: Types.ObjectId): Promise<Types.ObjectId[]> {
    const userRoles = await this.userRoleModel
      .find({ roleId })
      .select('userId')
      .lean<{ userId: Types.ObjectId }[]>();

    return userRoles.map((ur) => ur.userId);
  }

  async countByRoleId(roleId: Types.ObjectId): Promise<number> {
    return this.userRoleModel.countDocuments({ roleId });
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

  async replaceUserRoles(
    userId: Types.ObjectId,
    roleIds: Types.ObjectId[],
  ): Promise<void> {
    await this.userRoleModel.deleteMany({ userId });
    if (!roleIds.length) return;

    await this.userRoleModel.bulkWrite(
      roleIds.map((roleId) => ({
        updateOne: {
          filter: { userId, roleId },
          update: { $set: { userId, roleId } },
          upsert: true,
        },
      })),
    );
  }
}
