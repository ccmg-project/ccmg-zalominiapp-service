import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  UserRole,
  UserRoleDocument,
} from 'src/user-roles/schemas/user-role.schema';

@Injectable()
export class UserRoleRepository {
  constructor(
    @InjectModel(UserRole.name)
    private readonly userRoleModel: Model<UserRoleDocument>,
  ) {}

  async findRoleIdsByUserId(userId: Types.ObjectId): Promise<Types.ObjectId[]> {
    const userRoles = await this.userRoleModel
      .find({ userId })
      .select('roleId')
      .lean();

    return userRoles.map((ur) => ur.roleId);
  }
}
