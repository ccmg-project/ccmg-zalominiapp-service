import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { UserRoleRepository } from 'src/modules/user-roles/public-api';

type CacheManager = {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T, ttl?: number): Promise<void>;
  del(key: string): Promise<void>;
};

@Injectable()
export class AccessCacheService {
  private readonly ttlMs = 60_000;

  constructor(
    @Inject(CACHE_MANAGER) private readonly cacheManager: CacheManager,
    private readonly userRoleRepository: UserRoleRepository,
  ) {}

  getUserCacheKey(userId: string): string {
    return `access:user:${userId}`;
  }

  async get<T>(userId: string): Promise<T | undefined> {
    return this.cacheManager.get<T>(this.getUserCacheKey(userId));
  }

  async set<T>(userId: string, value: T): Promise<void> {
    await this.cacheManager.set(
      this.getUserCacheKey(userId),
      value,
      this.ttlMs,
    );
  }

  async invalidateUser(userId: string): Promise<void> {
    await this.cacheManager.del(this.getUserCacheKey(userId));
  }

  async invalidateUsers(userIds: Types.ObjectId[]): Promise<void> {
    await Promise.all(
      userIds.map((userId) => this.invalidateUser(userId.toString())),
    );
  }

  async invalidateRoleUsers(roleId: Types.ObjectId): Promise<void> {
    const userIds = await this.userRoleRepository.findUserIdsByRoleId(roleId);
    await this.invalidateUsers(userIds);
  }
}
