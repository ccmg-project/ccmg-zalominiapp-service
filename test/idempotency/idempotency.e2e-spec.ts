import { ConflictException } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';

import { IdempotencyInterceptor } from '../../src/common/idempotency/idempotency.interceptor';
import { IdempotencyStatus } from '../../src/common/idempotency/schemas/idempotency-key.schema';
import { resolveIdempotencyConfig } from '../../src/config/idempotency.config';

function contextFor(
  body: unknown,
  key = 'key-1',
  route = {
    baseUrl: '',
    path: '/v1/exams/:examId/submit',
    requestPath: '/v1/exams/exam-1/submit',
  },
) {
  const response = {
    statusCode: 200,
    status: jest.fn(),
  };
  response.status.mockReturnValue(response);

  return {
    response,
    context: {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          baseUrl: route.baseUrl,
          route: { path: route.path },
          path: route.requestPath,
          body,
          header: jest.fn((name: string) =>
            name === 'Idempotency-Key' ? key : undefined,
          ),
          user: { sub: 'user-1' },
        }),
        getResponse: () => response,
      }),
    } as any,
  };
}

describe('idempotency interceptor', () => {
  it('protects standard and custom exam submit routes by default', () => {
    expect(resolveIdempotencyConfig().requiredRoutes).toEqual(
      expect.arrayContaining([
        'POST /v1/exams/:examId/submit',
        'POST /v1/custom-exams/submit',
      ]),
    );
  });

  it('applies idempotency to custom exam submit', async () => {
    const { context, response } = contextFor({ answer: 1 }, 'key-1', {
      baseUrl: '/v1/custom-exams',
      path: '/submit',
      requestPath: '/v1/custom-exams/submit',
    });
    const interceptor = new IdempotencyInterceptor(
      {
        begin: jest.fn().mockResolvedValue({
          status: IdempotencyStatus.COMPLETED,
          responseSnapshot: { statusCode: 200, body: { custom: true } },
        }),
        complete: jest.fn(),
      } as any,
      {
        get: jest.fn().mockReturnValue(['POST /v1/custom-exams/submit']),
      } as any,
    );
    const next = { handle: jest.fn().mockReturnValue(of({ custom: false })) };

    await expect(
      lastValueFrom(interceptor.intercept(context, next)),
    ).resolves.toEqual({
      custom: true,
    });
    expect(response.status).toHaveBeenCalledWith(200);
    expect(next.handle).not.toHaveBeenCalled();
  });

  it('replays a completed response for a duplicate command', async () => {
    const { context, response } = contextFor({ answer: 1 });
    const interceptor = new IdempotencyInterceptor(
      {
        begin: jest.fn().mockResolvedValue({
          status: IdempotencyStatus.COMPLETED,
          responseSnapshot: { statusCode: 201, body: { ok: true } },
        }),
        complete: jest.fn(),
      } as any,
      {
        get: jest.fn().mockReturnValue(['POST /v1/exams/:examId/submit']),
      } as any,
    );
    const next = { handle: jest.fn().mockReturnValue(of({ ok: false })) };

    await expect(
      lastValueFrom(interceptor.intercept(context, next)),
    ).resolves.toEqual({
      ok: true,
    });
    expect(response.status).toHaveBeenCalledWith(201);
    expect(next.handle).not.toHaveBeenCalled();
  });

  it('rejects a duplicate command while the first command is in progress', async () => {
    const { context } = contextFor({ answer: 1 });
    const interceptor = new IdempotencyInterceptor(
      {
        begin: jest.fn().mockResolvedValue({
          status: IdempotencyStatus.IN_PROGRESS,
        }),
        complete: jest.fn(),
      } as any,
      {
        get: jest.fn().mockReturnValue(['POST /v1/exams/:examId/submit']),
      } as any,
    );

    await expect(
      lastValueFrom(interceptor.intercept(context, { handle: jest.fn() })),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects a reused key with a different request hash', async () => {
    const { context } = contextFor({ answer: 2 });
    const interceptor = new IdempotencyInterceptor(
      {
        begin: jest
          .fn()
          .mockRejectedValue(
            new ConflictException(
              'Idempotency-Key was reused with a different request payload.',
            ),
          ),
        complete: jest.fn(),
      } as any,
      {
        get: jest.fn().mockReturnValue(['POST /v1/exams/:examId/submit']),
      } as any,
    );

    await expect(
      lastValueFrom(interceptor.intercept(context, { handle: jest.fn() })),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
