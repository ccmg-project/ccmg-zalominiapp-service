// src/auth/auth.module.ts
import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';

import { AuthController } from './auth.controller';
import { ZaloService } from './services/zalo.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

import { UserModule } from 'src/modules/users/public-api';
import { NotificationModule } from 'src/modules/notifications/public-api';
import { PermissionModule } from 'src/modules/permissions/public-api';
import { RolesModule } from 'src/modules/roles/public-api';
import { UserRoleModule } from 'src/modules/user-roles/public-api';
import { AuthService } from './services/auth.service';
import { SocialAuthService } from './services/social-auth.service';
import { AuthTokenService } from './services/auth-token.service';
import { AuthRoleService } from './services/auth-role.service';
import { RankingModule } from 'src/modules/ranking/public-api';

@Module({
  imports: [
    HttpModule,
    ConfigModule,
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
