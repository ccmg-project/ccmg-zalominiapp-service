import { Module, Global } from '@nestjs/common';
import { STORAGE_SERVICE } from './storage.interface';
import { S3Provider } from './providers/s3.provider';
import { StorageController } from './storage.controller';

@Global()
@Module({
  controllers: [StorageController],
  providers: [
    {
      provide: STORAGE_SERVICE,
      useClass: S3Provider,
    },
  ],
  exports: [STORAGE_SERVICE],
})
export class StorageModule { }
