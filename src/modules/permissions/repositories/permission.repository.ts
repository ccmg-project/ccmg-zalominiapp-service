import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Permission,
  PermissionDocument,
} from 'src/modules/permissions/schemas/permission.schema';
import {
  PERMISSION_REGISTRY,
  PermissionDefinition,
} from '../constants/permission-registry.constant';

@Injectable()
export class PermissionRepository {
  constructor(
    @InjectModel(Permission.name)
    private readonly permissionModel: Model<PermissionDocument>,
  ) {}

  async findPermissionsByRoleIds(roleIds: Types.ObjectId[]) {
    return this.permissionModel
      .find({ roleId: { $in: roleIds }, allowed: true })
      .select('action resource')
      .lean();
  }

  async findActiveByKeys(keys: string[]) {
    return this.permissionModel
      .find({ key: { $in: keys }, isActive: true })
      .lean();
  }

  async findByKeys(keys: string[]) {
    return this.permissionModel.find({ key: { $in: keys } }).lean();
  }

  async findActiveByIds(ids: Types.ObjectId[]) {
    return this.permissionModel
      .find({ _id: { $in: ids }, isActive: true })
      .select('key action resource group description isActive')
      .lean();
  }

  async findAll() {
    return this.permissionModel.find().sort({ group: 1, key: 1 }).lean();
  }

  async syncRegistry(
    definitions: PermissionDefinition[] = PERMISSION_REGISTRY,
  ) {
    if (!definitions.length) return;

    await this.permissionModel.bulkWrite(
      definitions.map((permission) => ({
        updateOne: {
          filter: { key: permission.key },
          update: {
            $set: {
              key: permission.key,
              action: permission.action,
              resource: permission.resource,
              group: permission.group,
              description: permission.description,
              isActive: true,
            },
          },
          upsert: true,
        },
      })),
    );
  }
}
