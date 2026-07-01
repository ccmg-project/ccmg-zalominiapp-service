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

import { UserModule } from '../users/user.module'; // ← UserRepository từ đây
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
import { PermissionModule } from 'src/modules/permissions/permission.module';
import { RolesModule } from 'src/modules/roles/roles.module';
import { UserRoleModule } from 'src/modules/user-roles/user-role.module';
import { AuthService } from './services/auth.service';
import { SocialAuthService } from './services/social-auth.service';
import { AuthTokenService } from './services/auth-token.service';
import { AuthRoleService } from './services/auth-role.service';
import { RankingModule } from '../ranking/ranking.module';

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
        secret: config.get<string>('auth.jwt.accessSecret'),
        signOptions: {
          expiresIn: config.get<string>(
            'auth.jwt.accessExpiresIn',
            '1h',
          ) as any,
        },
      }),
    }),
    UserModule,
    NotificationModule,
    PermissionModule,
    RolesModule,
    UserRoleModule,
    RankingModule,
  ],
  providers: [
    AuthService,
    AuthRoleService,
    AuthTokenService,
    ZaloService,
    SocialAuthService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
  controllers: [AuthController],
  exports: [
    AuthService,
    AuthTokenService,
    JwtModule,
    UserModule,
    SocialAuthService,
  ],
})
export class AuthModule {}
