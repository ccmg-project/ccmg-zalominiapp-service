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

    // Chỉ áp dụng idempotency cho những route được cấu hình là critical.
    if (!requiredRoutes.includes(route)) {
      return next.handle();
    }

    // Client phải tự sinh key và gửi qua header để BE nhận diện lần retry.
    const key = request.header('Idempotency-Key');
    if (!key) {
      throw new ConflictException('Idempotency-Key header is required.');
    }

    // Scope định nghĩa phạm vi chống trùng: cùng key, cùng route, cùng user.
    // requestHash giúp phát hiện trường hợp dùng lại key nhưng body khác.
    const user = request as Request & { user?: { sub?: string; _id?: string } };
    const scope = {
      key,
      route,
      userId: user.user?.sub ?? user.user?._id,
      requestHash: this.hashRequestBody(request.body),
    };

    return from(this.store.begin(scope)).pipe(
      mergeMap((existing) => {
        // Nếu request trước đã hoàn tất, trả lại response đã lưu thay vì chạy service lần nữa.
        if (existing?.status === IdempotencyStatus.COMPLETED) {
          response.status(existing.responseSnapshot?.statusCode ?? 200);
          return of(existing.responseSnapshot?.body);
        }

        // Nếu request cùng key đang xử lý, chặn request sau để tránh double-submit.
        if (existing?.status === IdempotencyStatus.IN_PROGRESS) {
          throw new ConflictException(
            'Request with this Idempotency-Key is in progress.',
          );
        }

        return next.handle().pipe(
          tap((body) => {
            // Lưu snapshot response để lần retry sau có thể replay y nguyên.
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
    // Hash body để đảm bảo cùng một Idempotency-Key chỉ được dùng cho cùng payload.
    return createHash('sha256')
      .update(JSON.stringify(body ?? null))
      .digest('hex');
  }

  private resolveRoute(request: Request): string {
    // Express có thể trả về route path ở nhiều dạng khác nhau.
    // Chuẩn hóa về dạng public route để so với idempotency.requiredRoutes.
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
