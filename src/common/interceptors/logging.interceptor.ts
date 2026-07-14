// src/common/interceptors/logging.interceptor.ts

import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { Request, Response } from 'express';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  constructor(
    @Inject(WINSTON_MODULE_PROVIDER)
    private readonly logger: Logger,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const ctx = context.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();

    const { method, originalUrl, headers } = request;
    const requestId = headers['x-request-id'] as string;
    const userId =
      (request as any).user?.sub || (request as any).user?._id || 'anonymous';
    const startTime = Date.now();

    this.logger.info('Incoming request', {
      requestId,
      method,
      path: originalUrl,
      userId,
      userAgent: headers['user-agent'],
      ip: request.ip,
    });

    return next.handle().pipe(
      tap({
        next: () => {
          const duration = Date.now() - startTime;
          this.logger.info('Request completed', {
            requestId,
            method,
            path: originalUrl,
            statusCode: response.statusCode,
            duration,
            userId,
          });
        },
        error: (error) => {
          const duration = Date.now() - startTime;
          this.logger.error('Request failed', {
            requestId,
            method,
            path: originalUrl,
            statusCode: error?.status || error?.getStatus?.() || 500,
            duration,
            userId,
            error: error?.message,
            stack: error?.stack,
          });
        },
      }),
    );
  }
}
