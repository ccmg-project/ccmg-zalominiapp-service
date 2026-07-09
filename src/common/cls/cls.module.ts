import { Module } from '@nestjs/common';
import { ClsModule as NestjsClsModule } from 'nestjs-cls';

import { CORRELATION_ID_CLS_KEY } from './correlation';

@Module({
  imports: [
    NestjsClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        saveReq: true,
        saveRes: true,
        generateId: false,
        setup: (cls, req) => {
          const requestId = req.headers?.['x-request-id'];
          if (typeof requestId === 'string' && requestId.length > 0) {
            cls.set(CORRELATION_ID_CLS_KEY, requestId);
          }
        },
      },
    }),
  ],
  exports: [NestjsClsModule],
})
export class AppClsModule {}
