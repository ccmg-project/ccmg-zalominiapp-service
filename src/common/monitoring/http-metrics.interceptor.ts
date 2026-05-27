import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';
import { MetricsService } from './metrics.service';

@Injectable()
export class HttpMetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const ctx = context.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();
    const startTime = process.hrtime.bigint();

    return next.handle().pipe(
      tap({
        next: () => this.record(request, response, startTime),
        error: (error) => this.record(request, response, startTime, error),
      }),
    );
  }

  private record(
    request: Request,
    response: Response,
    startTime: bigint,
    error?: { status?: number; getStatus?: () => number },
  ) {
    const route = this.getRouteLabel(request);

    if (route === '/metrics') {
      return;
    }

    const durationSeconds =
      Number(process.hrtime.bigint() - startTime) / 1_000_000_000;
    const statusCode = String(
      error?.status ?? error?.getStatus?.() ?? response.statusCode ?? 500,
    );
    const labels = {
      method: request.method,
      route,
      status_code: statusCode,
    };

    this.metrics.httpRequestsTotal.inc(labels);
    this.metrics.httpRequestDurationSeconds.observe(labels, durationSeconds);
  }

  private getRouteLabel(request: Request): string {
    const routePath = request.route?.path;

    if (typeof routePath === 'string') {
      return `${request.baseUrl || ''}${routePath}`;
    }

    return request.path || request.originalUrl?.split('?')[0] || 'unknown';
  }
}
