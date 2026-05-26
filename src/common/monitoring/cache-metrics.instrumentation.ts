import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable, OnModuleInit, Optional } from '@nestjs/common';
import { MetricsService } from './metrics.service';

const PATCHED = Symbol.for('ccmg.monitoring.cache.patched');

type CacheLike = {
  [PATCHED]?: boolean;
  get?: (...args: any[]) => any;
  set?: (...args: any[]) => any;
  del?: (...args: any[]) => any;
  delete?: (...args: any[]) => any;
  reset?: (...args: any[]) => any;
  clear?: (...args: any[]) => any;
  wrap?: (...args: any[]) => any;
};

@Injectable()
export class CacheMetricsInstrumentation implements OnModuleInit {
  constructor(
    private readonly metrics: MetricsService,
    @Optional()
    @Inject(CACHE_MANAGER)
    private readonly cacheManager?: CacheLike,
  ) {}

  onModuleInit() {
    if (!this.cacheManager || this.cacheManager[PATCHED]) {
      return;
    }

    this.cacheManager[PATCHED] = true;
    this.patch('get', (result) =>
      result === undefined || result === null ? 'miss' : 'hit',
    );
    this.patch('set');
    this.patch('del');
    this.patch('delete');
    this.patch('reset');
    this.patch('clear');
    this.patch('wrap');
  }

  private patch(
    operation: keyof CacheLike,
    statusResolver: (result: any) => string = () => 'success',
  ) {
    const original = this.cacheManager?.[operation];

    if (typeof original !== 'function') {
      return;
    }

    const metrics = this.metrics;

    (this.cacheManager as any)[operation] =
      async function patchedCacheOperation(...args: any[]) {
        const op = String(operation);
        const end = metrics.cacheOperationDurationSeconds.startTimer({
          operation: op,
        });

        metrics.cacheOperationsActive.inc({ operation: op });

        try {
          const result = await original.apply(this, args);
          const status = statusResolver(result);
          end({ status });
          metrics.cacheOperationsTotal.inc({ operation: op, status });
          return result;
        } catch (error) {
          end({ status: 'error' });
          metrics.cacheOperationsTotal.inc({ operation: op, status: 'error' });
          throw error;
        } finally {
          metrics.cacheOperationsActive.dec({ operation: op });
        }
      };
  }
}
