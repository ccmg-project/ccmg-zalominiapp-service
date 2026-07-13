// permission/permission.module.ts
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { Permission, PermissionSchema } from './schemas/permission.schema';
import {
  RolePermission,
  RolePermissionSchema,
} from './schemas/role-permission.schema';
import { PermissionRepository } from './repositories/permission.repository';
import { RolePermissionRepository } from './repositories/role-permission.repository';
import { PermissionGuard } from './guards/permissions.guard';
import { UserRoleModule } from 'src/modules/user-roles/public-api';
import { RolesModule } from 'src/modules/roles/public-api';
import { UserLookupModule } from 'src/modules/users/public-api';
import { AccessControlService } from './services/access-control.service';
import { AdminAccessService } from './services/admin-access.service';
import { AccessCacheService } from './services/access-cache.service';
import { AdminAccessController } from './admin-access.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Permission.name, schema: PermissionSchema },
      { name: RolePermission.name, schema: RolePermissionSchema },
    ]),
    UserRoleModule,
    RolesModule,
    UserLookupModule,
  ],
  providers: [
    PermissionRepository,
    RolePermissionRepository,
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
    UserRoleModule,
    AccessControlService,
    AccessCacheService,
    MongooseModule,
  ],
  controllers: [AdminAccessController],
})
export class PermissionModule { }
