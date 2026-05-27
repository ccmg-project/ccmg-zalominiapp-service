import { Injectable, OnModuleInit } from '@nestjs/common';
import * as mongoose from 'mongoose';
import { MetricsService } from './metrics.service';

const PATCHED = Symbol.for('ccmg.monitoring.mongoose.patched');

@Injectable()
export class MongooseMetricsInstrumentation implements OnModuleInit {
  constructor(private readonly metrics: MetricsService) {}

  onModuleInit() {
    const mongooseAny = mongoose as any;

    if (mongooseAny[PATCHED]) {
      return;
    }

    mongooseAny[PATCHED] = true;
    this.patchQueryExec();
    this.patchAggregateExec();
    this.patchDocumentSave();
  }

  private patchQueryExec() {
    const originalExec = (mongoose.Query.prototype as any).exec;
    const metrics = this.metrics;

    (mongoose.Query.prototype as any).exec = async function patchedExec(
      ...args: any[]
    ) {
      const model = this.model?.modelName ?? 'unknown';
      const operation = this.op ?? 'query';
      const end = metrics.databaseOperationDurationSeconds.startTimer({
        model,
        operation,
      });

      metrics.databaseOperationsActive.inc({ model, operation });

      try {
        const result = await originalExec.apply(this, args);
        end({ status: 'success' });
        metrics.databaseOperationsTotal.inc({
          model,
          operation,
          status: 'success',
        });
        return result;
      } catch (error) {
        end({ status: 'error' });
        metrics.databaseOperationsTotal.inc({
          model,
          operation,
          status: 'error',
        });
        throw error;
      } finally {
        metrics.databaseOperationsActive.dec({ model, operation });
      }
    };
  }

  private patchAggregateExec() {
    const originalExec = (mongoose.Aggregate.prototype as any).exec;
    const metrics = this.metrics;

    (mongoose.Aggregate.prototype as any).exec =
      async function patchedAggregateExec(...args: any[]) {
        const model = this.model?.()?.modelName ?? 'unknown';
        const operation = 'aggregate';
        const end = metrics.databaseOperationDurationSeconds.startTimer({
          model,
          operation,
        });

        metrics.databaseOperationsActive.inc({ model, operation });

        try {
          const result = await originalExec.apply(this, args);
          end({ status: 'success' });
          metrics.databaseOperationsTotal.inc({
            model,
            operation,
            status: 'success',
          });
          return result;
        } catch (error) {
          end({ status: 'error' });
          metrics.databaseOperationsTotal.inc({
            model,
            operation,
            status: 'error',
          });
          throw error;
        } finally {
          metrics.databaseOperationsActive.dec({ model, operation });
        }
      };
  }

  private patchDocumentSave() {
    const originalSave = (mongoose.Model.prototype as any).save;
    const metrics = this.metrics;

    (mongoose.Model.prototype as any).save = async function patchedSave(
      ...args: any[]
    ) {
      const model = this.constructor?.modelName ?? 'unknown';
      const operation = 'save';
      const end = metrics.databaseOperationDurationSeconds.startTimer({
        model,
        operation,
      });

      metrics.databaseOperationsActive.inc({ model, operation });

      try {
        const result = await originalSave.apply(this, args);
        end({ status: 'success' });
        metrics.databaseOperationsTotal.inc({
          model,
          operation,
          status: 'success',
        });
        return result;
      } catch (error) {
        end({ status: 'error' });
        metrics.databaseOperationsTotal.inc({
          model,
          operation,
          status: 'error',
        });
        throw error;
      } finally {
        metrics.databaseOperationsActive.dec({ model, operation });
      }
    };
  }
}
