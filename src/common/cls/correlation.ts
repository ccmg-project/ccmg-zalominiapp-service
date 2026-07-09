import { ClsServiceManager } from 'nestjs-cls';

export const CORRELATION_ID_CLS_KEY = 'correlationId';

export function getCorrelationId(): string | undefined {
  const cls = ClsServiceManager.getClsService();
  if (!cls?.isActive()) return undefined;

  const correlationId = cls.get(CORRELATION_ID_CLS_KEY);
  return typeof correlationId === 'string' ? correlationId : undefined;
}
