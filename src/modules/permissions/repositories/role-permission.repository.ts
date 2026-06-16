import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  RolePermission,
  RolePermissionDocument,
} from '../schemas/role-permission.schema';

@Injectable()
export class RolePermissionRepository {
  constructor(
    @InjectModel(RolePermission.name)
    private readonly rolePermissionModel: Model<RolePermissionDocument>,
  ) {}

  async findPermissionIdsByRoleIds(
    roleIds: Types.ObjectId[],
  ): Promise<Types.ObjectId[]> {
    const records = await this.rolePermissionModel
      .find({ roleId: { $in: roleIds } })
      .select('permissionId')
      .lean<{ permissionId: Types.ObjectId }[]>();

    return records.map((record) => record.permissionId);
  }

  async findRoleIdsByPermissionId(permissionId: Types.ObjectId) {
    const records = await this.rolePermissionModel
      .find({ permissionId })
      .select('roleId')
      .lean<{ roleId: Types.ObjectId }[]>();

    return records.map((record) => record.roleId);
  }

  async countByRoleId(roleId: Types.ObjectId): Promise<number> {
    return this.rolePermissionModel.countDocuments({ roleId });
  }

  async replaceRolePermissions(
    roleId: Types.ObjectId,
    permissionIds: Types.ObjectId[],
  ): Promise<void> {
    await this.rolePermissionModel.deleteMany({ roleId });
    if (!permissionIds.length) return;

    await this.rolePermissionModel.bulkWrite(
      permissionIds.map((permissionId) => ({
        updateOne: {
          filter: { roleId, permissionId },
          update: { $set: { roleId, permissionId } },
          upsert: true,
        },
      })),
    );
  }

  async upsertMany(
    mappings: { roleId: Types.ObjectId; permissionId: Types.ObjectId }[],
  ) {
    if (!mappings.length) return;

    await this.rolePermissionModel.bulkWrite(
      mappings.map((mapping) => ({
        updateOne: {
          filter: mapping,
          update: { $set: mapping },
          upsert: true,
        },
      })),
    );
  }

  async deleteByRoleId(roleId: Types.ObjectId): Promise<void> {
    await this.rolePermissionModel.deleteMany({ roleId });
  }
}
