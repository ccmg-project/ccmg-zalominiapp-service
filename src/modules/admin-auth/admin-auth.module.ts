import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from 'src/modules/auth/auth.module';
import { UserModule } from 'src/modules/users/user.module';
import { AdminAuthController } from './admin-auth.controller';
import { AdminAuthService } from './services/admin-auth.service';

@Module({
  imports: [ConfigModule, AuthModule, UserModule],
  controllers: [AdminAuthController],
  providers: [AdminAuthService],
})
export class AdminAuthModule {}
