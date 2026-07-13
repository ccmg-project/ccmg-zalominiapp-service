import { ConflictException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';

import {
  IdempotencyKey,
  IdempotencyKeyDocument,
  IdempotencyResponseSnapshot,
  IdempotencyStatus,
} from './schemas/idempotency-key.schema';

export interface IdempotencyRecordScope {
  key: string;
  route: string;
  userId?: string;
  requestHash: string;
}

@Injectable()
export class IdempotencyStore {
  constructor(
    @InjectModel(IdempotencyKey.name)
    private readonly idempotencyModel: Model<IdempotencyKeyDocument>,
  ) {}

  async begin(scope: IdempotencyRecordScope): Promise<IdempotencyKey | null> {
    const existing = await this.idempotencyModel.findOne(
      this.scopeFilter(scope),
    );
    if (existing) {
      if (existing.requestHash !== scope.requestHash) {
        throw new ConflictException(
          'Idempotency-Key was reused with a different request payload.',
        );
      }

      return existing;
    }

    try {
      await this.idempotencyModel.create({
        key: scope.key,
        route: scope.route,
        userId: scope.userId,
        requestHash: scope.requestHash,
        status: IdempotencyStatus.IN_PROGRESS,
      });

      return null;
    } catch (error) {
      if (this.isDuplicateKeyError(error)) {
        return this.begin(scope);
      }
      throw error;
    }
  }

  async complete(
    scope: IdempotencyRecordScope,
    responseSnapshot: IdempotencyResponseSnapshot,
  ): Promise<void> {
    await this.idempotencyModel.updateOne(this.scopeFilter(scope), {
      $set: {
        status: IdempotencyStatus.COMPLETED,
        responseSnapshot,
      },
    });
  }

  private scopeFilter(
    scope: Pick<IdempotencyRecordScope, 'key' | 'route' | 'userId'>,
  ) {
    return {
      key: scope.key,
      route: scope.route,
      userId: scope.userId,
    };
  }

  private isDuplicateKeyError(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code?: number }).code === 11000
      : false;
  }
}
