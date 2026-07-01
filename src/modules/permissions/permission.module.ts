// permission/permission.module.ts
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { Permission, PermissionSchema } from './schemas/permission.schema';
import {
  RolePermission,
  RolePermissionSchema,
} from './schemas/role-permission.schema';
import {
  UserRole,
  UserRoleSchema,
} from 'src/modules/user-roles/schemas/user-role.schema';
import { PermissionRepository } from './repositories/permission.repository';
import { RolePermissionRepository } from './repositories/role-permission.repository';
import { UserRoleRepository } from 'src/modules/user-roles/repositories/user-role.repository';
import { PermissionGuard } from './guards/permissions.guard';
import { UserRoleModule } from 'src/modules/user-roles/user-role.module';
import { RolesModule } from 'src/modules/roles/roles.module';
import { AccessControlService } from './services/access-control.service';
import { AdminAccessService } from './services/admin-access.service';
import { AccessCacheService } from './services/access-cache.service';
import { AdminAccessController } from './admin-access.controller';
import { User, UserSchema } from '../users/schemas/user.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Permission.name, schema: PermissionSchema },
      { name: RolePermission.name, schema: RolePermissionSchema },
      { name: UserRole.name, schema: UserRoleSchema },
      { name: User.name, schema: UserSchema },
    ]),
    UserRoleModule,
    RolesModule,
  ],
  providers: [
    PermissionRepository,
    RolePermissionRepository,
    UserRoleRepository,
    AccessControlService,
    AdminAccessService,
    AccessCacheService,
    {
      provide: APP_GUARD, // ← Key: register guard tại đây
      useClass: PermissionGuard, // ← Nest tự inject đúng scope
    },
  ],
  exports: [
    PermissionRepository,
    RolePermissionRepository,
    UserRoleRepository,
    AccessControlService,
    AccessCacheService,
    MongooseModule,
  ],
  controllers: [AdminAccessController],
})
export class PermissionModule { }
