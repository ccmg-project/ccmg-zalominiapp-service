import { Injectable } from '@nestjs/common';
import { Counter, Gauge, Histogram, Registry, register } from 'prom-client';

function getOrCreateMetric<T>(name: string, factory: () => T): T {
  return (register.getSingleMetric(name) as T | undefined) ?? factory();
}

@Injectable()
export class MetricsService {
  readonly httpRequestsTotal: Counter<string>;
  readonly httpRequestDurationSeconds: Histogram<string>;
  readonly databaseOperationsTotal: Counter<string>;
  readonly databaseOperationDurationSeconds: Histogram<string>;
  readonly databaseOperationsActive: Gauge<string>;
  readonly cacheOperationsTotal: Counter<string>;
  readonly cacheOperationDurationSeconds: Histogram<string>;
  readonly cacheOperationsActive: Gauge<string>;
  readonly outboxPendingTotal: Gauge<string>;
  readonly outboxFailedTotal: Gauge<string>;
  readonly outboxAgedPendingTotal: Gauge<string>;

  constructor() {
    this.httpRequestsTotal = getOrCreateMetric(
      'http_requests_total',
      () =>
        new Counter({
          name: 'http_requests_total',
          help: 'Total number of HTTP requests.',
          labelNames: ['method', 'route', 'status_code'] as const,
        }),
    );

    this.httpRequestDurationSeconds = getOrCreateMetric(
      'http_request_duration_seconds',
      () =>
        new Histogram({
          name: 'http_request_duration_seconds',
          help: 'HTTP request duration in seconds.',
          labelNames: ['method', 'route', 'status_code'] as const,
          buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
        }),
    );

    this.databaseOperationsTotal = getOrCreateMetric(
      'database_operations_total',
      () =>
        new Counter({
          name: 'database_operations_total',
          help: 'Total number of database operations.',
          labelNames: ['model', 'operation', 'status'] as const,
        }),
    );

    this.databaseOperationDurationSeconds = getOrCreateMetric(
      'database_operation_duration_seconds',
      () =>
        new Histogram({
          name: 'database_operation_duration_seconds',
          help: 'Database operation duration in seconds.',
          labelNames: ['model', 'operation', 'status'] as const,
          buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
        }),
    );

    this.databaseOperationsActive = getOrCreateMetric(
      'database_operations_active',
      () =>
        new Gauge({
          name: 'database_operations_active',
          help: 'Number of active database operations.',
          labelNames: ['model', 'operation'] as const,
        }),
    );

    this.cacheOperationsTotal = getOrCreateMetric(
      'cache_operations_total',
      () =>
        new Counter({
          name: 'cache_operations_total',
          help: 'Total number of cache operations.',
          labelNames: ['operation', 'status'] as const,
        }),
    );

    this.cacheOperationDurationSeconds = getOrCreateMetric(
      'cache_operation_duration_seconds',
      () =>
        new Histogram({
          name: 'cache_operation_duration_seconds',
          help: 'Cache operation duration in seconds.',
          labelNames: ['operation', 'status'] as const,
          buckets: [0.0005, 0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5],
        }),
    );

    this.cacheOperationsActive = getOrCreateMetric(
      'cache_operations_active',
      () =>
        new Gauge({
          name: 'cache_operations_active',
          help: 'Number of active cache operations.',
          labelNames: ['operation'] as const,
        }),
    );

    this.outboxPendingTotal = getOrCreateMetric(
      'outbox_pending_total',
      () =>
        new Gauge({
          name: 'outbox_pending_total',
          help: 'Number of pending outbox events.',
        }),
    );

    this.outboxFailedTotal = getOrCreateMetric(
      'outbox_failed_total',
      () =>
        new Gauge({
          name: 'outbox_failed_total',
          help: 'Number of failed outbox events.',
        }),
    );

    this.outboxAgedPendingTotal = getOrCreateMetric(
      'outbox_aged_pending_total',
      () =>
        new Gauge({
          name: 'outbox_aged_pending_total',
          help: 'Number of pending outbox events older than the alert threshold.',
        }),
    );
  }

  static registry(): Registry {
    return register;
  }
}
