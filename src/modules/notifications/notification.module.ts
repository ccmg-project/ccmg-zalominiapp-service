import { Module, forwardRef } from '@nestjs/common';
import { NotificationGateway } from './notification.gateway';
import { AuthModule } from 'src/modules/auth/public-api';

@Module({
  imports: [forwardRef(() => AuthModule)],
  providers: [NotificationGateway],
  exports: [NotificationGateway],
})
export class NotificationModule {}
