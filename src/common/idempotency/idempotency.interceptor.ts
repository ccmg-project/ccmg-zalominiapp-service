import {
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { Request, Response } from 'express';
import { Observable, from, of } from 'rxjs';
import { mergeMap, tap } from 'rxjs/operators';

import { IdempotencyStore } from './idempotency.store';
import { IdempotencyStatus } from './schemas/idempotency-key.schema';

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly store: IdempotencyStore,
    private readonly configService: ConfigService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const route = this.resolveRoute(request);
    const requiredRoutes =
      this.configService.get<string[]>('idempotency.requiredRoutes') ?? [];

    if (!requiredRoutes.includes(route)) {
      return next.handle();
    }

    const key = request.header('Idempotency-Key');
    if (!key) {
      throw new ConflictException('Idempotency-Key header is required.');
    }

    const user = request as Request & { user?: { sub?: string; _id?: string } };
    const scope = {
      key,
      route,
      userId: user.user?.sub ?? user.user?._id,
      requestHash: this.hashRequestBody(request.body),
    };

    return from(this.store.begin(scope)).pipe(
      mergeMap((existing) => {
        if (existing?.status === IdempotencyStatus.COMPLETED) {
          response.status(existing.responseSnapshot?.statusCode ?? 200);
          return of(existing.responseSnapshot?.body);
        }

        if (existing?.status === IdempotencyStatus.IN_PROGRESS) {
          throw new ConflictException(
            'Request with this Idempotency-Key is in progress.',
          );
        }

        return next.handle().pipe(
          tap((body) => {
            void this.store.complete(scope, {
              statusCode: response.statusCode,
              body,
            });
          }),
        );
      }),
    );
  }

  private hashRequestBody(body: unknown): string {
    return createHash('sha256')
      .update(JSON.stringify(body ?? null))
      .digest('hex');
  }

  private resolveRoute(request: Request): string {
    // Express may expose either the controller-prefixed path or only the method path.
    // Normalize candidates so config can use the stable public route.
    const method = request.method.toUpperCase();
    const routePath = request.route?.path;
    const candidates = [
      routePath,
      routePath && `${request.baseUrl ?? ''}${routePath}`,
      request.path,
    ]
      .filter((candidate): candidate is string => Boolean(candidate))
      .map((candidate) =>
        candidate.startsWith('/') ? candidate : `/${candidate}`,
      );

    return `${method} ${candidates.find((candidate) => candidate.startsWith('/v1/')) ?? candidates[0]}`;
  }
}
