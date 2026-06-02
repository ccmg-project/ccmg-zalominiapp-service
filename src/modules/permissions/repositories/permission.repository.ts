import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Permission,
  PermissionDocument,
} from 'src/modules/permissions/schemas/permission.schema';

@Injectable()
export class PermissionRepository {
  constructor(
    @InjectModel(Permission.name)
    private readonly permissionModel: Model<PermissionDocument>,
  ) { }

  async findPermissionsByRoleIds(roleIds: Types.ObjectId[]) {
    return this.permissionModel
      .find({ roleId: { $in: roleIds }, allowed: true })
      .select('action resource')
      .lean();
  }
}
