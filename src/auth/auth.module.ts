// src/auth/auth.module.ts
import { Module, forwardRef } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { ZaloService } from './services/zalo.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { UserRepository } from '../user/repositories/user.repository';

import { User, UserSchema } from '../user/schemas/user.schema';
import { NotificationModule } from '../notifications/notification.module';
import { UserService } from 'src/user/user.service';
import { RolesModule } from '../roles/roles.module';

@Module({
  imports: [
    HttpModule,
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
        signOptions: { expiresIn: '1h' },
      }),
    }),
    NotificationModule,
    forwardRef(() => RolesModule),
  ],
  providers: [AuthService, ZaloService, UserRepository, UserService, JwtAuthGuard],
  controllers: [AuthController],
  exports: [AuthService, UserRepository, JwtAuthGuard, JwtModule],
})
export class AuthModule {}