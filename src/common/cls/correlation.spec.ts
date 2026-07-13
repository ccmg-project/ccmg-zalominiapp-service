import { Response } from 'express';
import { ClsService } from 'nestjs-cls';
import { Test } from '@nestjs/testing';

import { RequestIdMiddleware } from '../middleware/request-id.middleware';
import { AppClsModule } from './cls.module';
import { getCorrelationId } from './correlation';

describe('correlation context', () => {
  it('seeds x-request-id into CLS and keeps it stable in a request', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppClsModule],
    }).compile();
    const cls = moduleRef.get(ClsService);
    const middleware = new RequestIdMiddleware(cls);
    const response = {
      setHeader: jest.fn(),
    } as unknown as Response;
    const next = jest.fn();

    cls.run(() => {
      const request = {
        headers: {
          'x-request-id': 'request-123',
        },
      };

      middleware.use(request as any, response, next);

      expect(getCorrelationId()).toBe('request-123');
      expect(getCorrelationId()).toBe('request-123');
      expect(response.setHeader).toHaveBeenCalledWith(
        'X-Request-ID',
        'request-123',
      );
      expect(next).toHaveBeenCalledTimes(1);
    });

    await moduleRef.close();
  });
});
