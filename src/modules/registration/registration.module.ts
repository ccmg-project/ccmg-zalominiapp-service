import { Module } from '@nestjs/common';
import { RegistrationController } from './registration.controller';
import { RegistrationService } from './services/registration.service';
import { AuthModule } from 'src/modules/auth/public-api';

@Module({
  imports: [AuthModule],
  controllers: [RegistrationController],
  providers: [RegistrationService],
})
export class RegistrationModule {}
