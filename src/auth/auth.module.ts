// src/auth/auth.module.ts
import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';

import { AuthController } from './auth.controller';
import { ZaloService } from './services/zalo.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

import { UserModule } from '../user/user.module'; // ← UserRepository từ đây
import { NotificationModule } from '../notifications/notification.module';
import { Role, RoleSchema } from '../roles/schemas/role.schema';
import {
  UserRole,
  UserRoleSchema,
} from '../user-roles/schemas/user-role.schema';
import {
  Permission,
  PermissionSchema,
} from '../permissions/schemas/permission.schema';
import { PermissionModule } from 'src/permissions/permission.module';
import { RolesModule } from 'src/roles/roles.module';
import { UserRoleModule } from 'src/user-roles/user-role.module';
import { AuthService } from './services/auth.service';
import { SocialAuthService } from './services/social-auth.service';

@Module({
  imports: [
    HttpModule,
    ConfigModule,
    MongooseModule.forFeature([
      { name: Role.name, schema: RoleSchema },
      { name: UserRole.name, schema: UserRoleSchema },
      { name: Permission.name, schema: PermissionSchema },
    ]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
        signOptions: { expiresIn: '1h' },
      }),
    }),
    UserModule,
    NotificationModule,
    PermissionModule,
    RolesModule,
    UserRoleModule,
  ],
  providers: [
    AuthService,
    ZaloService,
    SocialAuthService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
  controllers: [AuthController],
  exports: [AuthService, JwtModule, UserModule, SocialAuthService],
})
export class AuthModule {}
