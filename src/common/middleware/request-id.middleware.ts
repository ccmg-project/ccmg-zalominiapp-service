// src/common/middleware/request-id.middleware.ts

import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { ClsService } from 'nestjs-cls';

import { CORRELATION_ID_CLS_KEY } from '../cls/correlation';

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  constructor(private readonly cls: ClsService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const requestId = (req.headers['x-request-id'] as string) || randomUUID();

    req.headers['x-request-id'] = requestId;
    res.setHeader('X-Request-ID', requestId);
    if (this.cls.isActive()) {
      this.cls.set(CORRELATION_ID_CLS_KEY, requestId);
    }

    next();
  }
}
