import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { PrometheusModule } from '@willsoto/nestjs-prometheus';
import { CacheMetricsInstrumentation } from './cache-metrics.instrumentation';
import { HttpMetricsInterceptor } from './http-metrics.interceptor';
import { MetricsService } from './metrics.service';
import { MongooseMetricsInstrumentation } from './mongoose-metrics.instrumentation';

@Module({
  imports: [PrometheusModule.register()],
  providers: [
    MetricsService,
    MongooseMetricsInstrumentation,
    CacheMetricsInstrumentation,
    {
      provide: APP_INTERCEPTOR,
      useClass: HttpMetricsInterceptor,
    },
  ],
  exports: [MetricsService],
})
export class MonitoringModule {}
