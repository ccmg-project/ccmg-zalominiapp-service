// permission/permission.module.ts
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { Permission, PermissionSchema } from './schemas/permission.schema';
import {
  UserRole,
  UserRoleSchema,
} from 'src/modules/user-roles/schemas/user-role.schema';
import { PermissionRepository } from './repositories/permission.repository';
import { UserRoleRepository } from 'src/modules/user-roles/repositories/user-role.repository';
import { PermissionGuard } from './guards/permissions.guard';
import { UserRoleModule } from 'src/modules/user-roles/user-role.module';
import { RolesModule } from 'src/modules/roles/roles.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Permission.name, schema: PermissionSchema },
      { name: UserRole.name, schema: UserRoleSchema },
    ]),
    UserRoleModule,
    RolesModule,
  ],
  providers: [
    PermissionRepository,
    UserRoleRepository,
    {
      provide: APP_GUARD, // ← Key: register guard tại đây
      useClass: PermissionGuard, // ← Nest tự inject đúng scope
    },
  ],
  exports: [PermissionRepository, UserRoleRepository, MongooseModule],
})
export class PermissionModule { }
