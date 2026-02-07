import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config'; // Đảm bảo đã cài @nestjs/config
import { AuthService } from './auth.service';
import { ZaloService } from './services/zalo.service'; // Service mới để giải mã
import { AuthController } from './auth.controller';
import { UserRepository } from 'src/user/repositories/user.repository';
import { User, UserSchema } from 'src/user/schemas/user.schema';
import { NotificationModule } from 'src/notifications/notification.module';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

@Module({
  imports: [
    HttpModule,
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET') || 'fallback_secret',
        signOptions: { expiresIn: '7d' },
      }),
    }),
    NotificationModule,
  ],
  providers: [AuthService, ZaloService, UserRepository, JwtAuthGuard],
  controllers: [AuthController],
  exports: [UserRepository, ZaloService, JwtAuthGuard, JwtModule],
})
export class AuthModule { }
