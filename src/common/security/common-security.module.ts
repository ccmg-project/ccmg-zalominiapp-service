import { Global, Module } from '@nestjs/common';
import { AccessTokenBlacklistService } from './access-token-blacklist.service';
import { SecurityLoggerService } from './security-logger.service';

@Global()
@Module({
  providers: [AccessTokenBlacklistService, SecurityLoggerService],
  exports: [AccessTokenBlacklistService, SecurityLoggerService],
})
export class CommonSecurityModule {}
